-- 0003: 複数スタッフ対応と権限管理（Issue #12）
-- 権限は owner（責任者）/ staff（スタッフ）の2種。businesses.owner_id（1ユーザー=1事業所）は維持し、
-- メンバーは business_members で追加参加する。
-- 個人情報の方針: 招待メールアドレスは business_invites に保持し、business_members.invited_email には
--   招待経由で参加した場合のみ owner が招待時に入力した値をコピーする（表示用）。auth.users は読まない。

create table public.business_members (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('owner','staff')),
  invited_email text,
  created_at timestamptz not null default now(),
  unique (business_id, user_id)
);
create index business_members_user_idx on public.business_members (user_id);

create table public.business_invites (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  email text not null,
  role text not null default 'staff' check (role in ('owner','staff')),
  token uuid not null unique default gen_random_uuid(),
  status text not null default 'pending' check (status in ('pending','accepted','revoked')),
  created_by uuid,
  expires_at timestamptz not null default (now() + interval '7 days'),
  created_at timestamptz not null default now()
);
create index business_invites_business_idx on public.business_invites (business_id);

-- 既存の事業所の owner を全件投入
insert into public.business_members (business_id, user_id, role)
select id, owner_id, 'owner' from public.businesses
on conflict (business_id, user_id) do nothing;

-- 新規事業所の owner も自動で members に入れる
create or replace function public.add_owner_member() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.business_members (business_id, user_id, role)
  values (new.id, new.owner_id, 'owner')
  on conflict (business_id, user_id) do nothing;
  return new;
end $$;
create trigger businesses_add_owner_member after insert on public.businesses
  for each row execute function public.add_owner_member();

create or replace function public.has_business_access(b uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.businesses where id = b and owner_id = auth.uid())
      or exists (select 1 from public.business_members where business_id = b and user_id = auth.uid());
$$;
revoke all on function public.has_business_access(uuid) from public;
grant execute on function public.has_business_access(uuid) to authenticated;

create or replace function public.is_business_owner(b uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.businesses where id = b and owner_id = auth.uid())
      or exists (select 1 from public.business_members where business_id = b and user_id = auth.uid() and role = 'owner');
$$;
revoke all on function public.is_business_owner(uuid) from public;
grant execute on function public.is_business_owner(uuid) to authenticated;

-- 互換: 既存参照が壊れないよう残し、中身は has_business_access と同じ
create or replace function public.owns_business(b uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.has_business_access(b);
$$;

create or replace function public.accept_business_invite(p_token uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  inv public.business_invites;
  my_email text;
begin
  if auth.uid() is null then
    raise exception 'ログインが必要です' using errcode = '42501';
  end if;
  select email into my_email from auth.users where id = auth.uid();
  select * into inv from public.business_invites where token = p_token for update;
  if not found then
    raise exception '招待が見つかりません' using errcode = '22023';
  end if;
  if inv.status <> 'pending' then
    raise exception 'この招待は既に使用済みか取り消されています' using errcode = '22023';
  end if;
  if inv.expires_at < now() then
    raise exception 'この招待は有効期限が切れています' using errcode = '22023';
  end if;
  if my_email is null or lower(btrim(inv.email)) <> lower(btrim(my_email)) then
    raise exception '招待されたメールアドレスでログインしてください' using errcode = '42501';
  end if;
  insert into public.business_members (business_id, user_id, role, invited_email)
  values (inv.business_id, auth.uid(), inv.role, inv.email)
  on conflict (business_id, user_id) do nothing; -- 既存メンバーの role は上書きしない
  update public.business_invites set status = 'accepted' where id = inv.id;
  return inv.business_id;
end $$;
revoke all on function public.accept_business_invite(uuid) from public;
grant execute on function public.accept_business_invite(uuid) to authenticated;

-- submit_report_confirmed: 権限チェックを owner のみに（本体は 0001 と同一）
create or replace function public.submit_report_confirmed(
  p_business_id uuid, p_fiscal_year integer, p_summary jsonb, p_digest text
) returns public.report_submissions
language plpgsql security definer set search_path = public as $$
declare
  result public.report_submissions;
begin
  if auth.uid() is null or not public.is_business_owner(p_business_id) then
    raise exception '権限がありません（責任者のみ提出済みにできます）' using errcode = '42501';
  end if;
  if p_digest is null or p_digest !~ '^[0-9a-f]{64}$' or p_summary is null then
    raise exception '承認された集計内容(digest)が必要です' using errcode = '22023';
  end if;
  insert into public.report_submissions
    (business_id, fiscal_year, status, summary, summary_digest, confirmed_by, confirmed_at)
  values (p_business_id, p_fiscal_year, 'draft', p_summary, p_digest, null, null)
  on conflict (business_id, fiscal_year) do update set summary = excluded.summary, summary_digest = excluded.summary_digest;
  update public.report_submissions
     set status = 'submitted', summary = p_summary, summary_digest = p_digest,
         confirmed_by = auth.uid(), confirmed_at = now()
   where business_id = p_business_id and fiscal_year = p_fiscal_year
  returning * into result;
  return result;
end $$;
revoke all on function public.submit_report_confirmed(uuid, integer, jsonb, text) from public;
grant execute on function public.submit_report_confirmed(uuid, integer, jsonb, text) to authenticated;

-- ---------------------------------------------------------------- RLS 張り替え
do $$
declare t text;
begin
  foreach t in array array['animals','care_records','daily_logs','breeding_records'] loop
    execute format('drop policy %I on public.%I', t || '_select', t);
    execute format('drop policy %I on public.%I', t || '_insert', t);
    execute format('drop policy %I on public.%I', t || '_update', t);
    execute format('create policy %I on public.%I for select to authenticated using (public.has_business_access(business_id))', t || '_select', t);
    execute format('create policy %I on public.%I for insert to authenticated with check (public.has_business_access(business_id))', t || '_insert', t);
    execute format('create policy %I on public.%I for update to authenticated using (public.has_business_access(business_id)) with check (public.has_business_access(business_id))', t || '_update', t);
  end loop;
end $$;

drop policy audit_logs_select on public.audit_logs;
drop policy audit_logs_insert on public.audit_logs;
create policy audit_logs_select on public.audit_logs for select to authenticated
  using (public.has_business_access(business_id));
create policy audit_logs_insert on public.audit_logs for insert to authenticated
  with check (public.has_business_access(business_id) and actor_id = auth.uid());

-- businesses: SELECT はメンバー、INSERT は従来どおり(0001)、UPDATE は owner のみ
drop policy businesses_select on public.businesses;
drop policy businesses_update on public.businesses;
create policy businesses_select on public.businesses for select to authenticated
  using (public.has_business_access(id));
create policy businesses_update on public.businesses for update to authenticated
  using (public.is_business_owner(id)) with check (public.is_business_owner(id));

-- report_submissions: SELECT はメンバー、作成・更新(draft)は owner のみ
drop policy report_submissions_select on public.report_submissions;
drop policy report_submissions_insert on public.report_submissions;
drop policy report_submissions_update on public.report_submissions;
create policy report_submissions_select on public.report_submissions for select to authenticated
  using (public.has_business_access(business_id));
create policy report_submissions_insert on public.report_submissions for insert to authenticated
  with check (public.is_business_owner(business_id) and status = 'draft');
create policy report_submissions_update on public.report_submissions for update to authenticated
  using (public.is_business_owner(business_id) and status = 'draft')
  with check (public.is_business_owner(business_id) and status = 'draft');

-- business_members / business_invites
alter table public.business_members enable row level security;
alter table public.business_invites enable row level security;

create policy business_members_select on public.business_members for select to authenticated
  using (public.has_business_access(business_id));
create policy business_members_insert on public.business_members for insert to authenticated
  with check (public.is_business_owner(business_id));
create policy business_members_update on public.business_members for update to authenticated
  using (public.is_business_owner(business_id)) with check (public.is_business_owner(business_id));
-- 事業所の登録 owner（businesses.owner_id）は削除不可
create policy business_members_delete on public.business_members for delete to authenticated
  using (public.is_business_owner(business_id)
         and user_id <> (select owner_id from public.businesses where id = business_id));

-- 招待: owner のみ。token での本人確認は accept_business_invite() 経由のみ
create policy business_invites_select on public.business_invites for select to authenticated
  using (public.is_business_owner(business_id));
create policy business_invites_insert on public.business_invites for insert to authenticated
  with check (public.is_business_owner(business_id) and status = 'pending');
create policy business_invites_update on public.business_invites for update to authenticated
  using (public.is_business_owner(business_id)) with check (public.is_business_owner(business_id));

revoke all on public.business_members, public.business_invites from anon;
grant select, insert, update, delete on public.business_members to authenticated;
grant select, insert, update on public.business_invites to authenticated;
