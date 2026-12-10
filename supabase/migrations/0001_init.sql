-- どうぶつ台帳（Animal Ledger）v0.1 初期スキーマ
-- 方針:
--  * 全テーブルで RLS を有効化。所有権は businesses.owner_id = auth.uid()（business 単位）。
--  * 確定(confirmed)行は必須項目が揃っていることを CHECK で保証。揃わない記録は draft 止まり。
--  * 台帳テーブルには DELETE ポリシーを置かない（v0.1 では削除不可。完全削除は承認ゲート付きの将来機能）。
--  * audit_logs は追記専用（UPDATE/DELETE/TRUNCATE をトリガで拒否）＋ハッシュ連鎖。
--  * report_submissions を 'submitted' にできる経路は submit_report_confirmed() のみ。

-- ---------------------------------------------------------------- helpers
create or replace function public.set_updated_at() returns trigger
language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end $$;

-- ---------------------------------------------------------------- businesses
create table public.businesses (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null unique references auth.users(id) on delete cascade, -- v0.1: 1ユーザー=1事業所
  name text not null check (length(btrim(name)) > 0),
  registration_number text,
  prefecture text,
  business_types text[] not null default '{}'
    check (business_types <@ array['boarding','sales','rental','exhibition','training','acquired_care']::text[]),
  handler_name text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger businesses_updated_at before update on public.businesses
  for each row execute function public.set_updated_at();

-- 所有者判定（RLS の再帰を避けるため security definer）
create or replace function public.owns_business(b uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.businesses where id = b and owner_id = auth.uid());
$$;
revoke all on function public.owns_business(uuid) from public;
grant execute on function public.owns_business(uuid) to authenticated;

-- ---------------------------------------------------------------- animals
create table public.animals (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  name text,
  species text check (species in ('dog','cat','other_mammal','bird','reptile')),
  breed text,
  sex text check (sex in ('male','female','unknown')),
  birth_date date,
  microchip_no text,
  acquired_from text,
  acquired_on date,
  notes text,
  status text not null default 'draft' check (status in ('draft','confirmed')),
  issues jsonb not null default '[]'::jsonb,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint animals_confirmed_complete check (status = 'draft' or (name is not null and species is not null))
);
create index animals_business_idx on public.animals (business_id);
create trigger animals_updated_at before update on public.animals
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------- care_records（取引・保管記録）
create table public.care_records (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  record_date date,
  animal_id uuid references public.animals(id) on delete restrict,
  animal_name text,       -- 個体台帳に無い預かり動物名
  animal_species text,    -- 定期報告の種別集計用
  counterparty_name text, -- 相手方（飼い主/購入者等）
  record_type text check (record_type in
    ('boarding_start','boarding_end','sale','rental','exhibition','training','acquisition')),
  content text,
  retain_until date,      -- 記録日 + 5年
  status text not null default 'draft' check (status in ('draft','confirmed')),
  issues jsonb not null default '[]'::jsonb,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint care_records_species_chk check (animal_species is null or animal_species in ('dog','cat','other_mammal','bird','reptile')),
  constraint care_records_confirmed_complete check (
    status = 'draft' or (
      record_date is not null and record_type is not null and counterparty_name is not null
      and retain_until is not null and (animal_id is not null or (animal_name is not null and animal_species is not null))
    ))
);
create index care_records_business_date_idx on public.care_records (business_id, record_date);
create trigger care_records_updated_at before update on public.care_records
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------- daily_logs（日次記録）
create table public.daily_logs (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  log_date date,
  cleaned boolean not null default false,
  disinfected boolean not null default false,
  patrolled boolean not null default false,
  performed_by text,
  abnormality_notes text,
  retain_until date,
  status text not null default 'draft' check (status in ('draft','confirmed')),
  issues jsonb not null default '[]'::jsonb,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint daily_logs_confirmed_complete check (
    status = 'draft' or (log_date is not null and performed_by is not null and retain_until is not null))
);
create index daily_logs_business_date_idx on public.daily_logs (business_id, log_date);
create trigger daily_logs_updated_at before update on public.daily_logs
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------- breeding_records（繁殖台帳）
-- 母個体の生涯出産回数は birth_date が入った確定行の件数から自動集計する（ビュー breeding_lifetime_births）。
create table public.breeding_records (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  mother_id uuid references public.animals(id) on delete restrict,
  mating_date date,
  sire_name text,
  birth_date date,
  litter_size integer check (litter_size is null or litter_size >= 0),
  cesarean boolean not null default false,
  vet_certificate boolean not null default false, -- 帝王切開時の獣医師の出生証明書・診断書の有無
  notes text,
  retain_until date,
  status text not null default 'draft' check (status in ('draft','confirmed')),
  issues jsonb not null default '[]'::jsonb,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint breeding_confirmed_complete check (
    status = 'draft' or (
      mother_id is not null and (mating_date is not null or birth_date is not null) and retain_until is not null))
);
create index breeding_business_idx on public.breeding_records (business_id, mother_id);
create trigger breeding_updated_at before update on public.breeding_records
  for each row execute function public.set_updated_at();

create view public.breeding_lifetime_births with (security_invoker = true) as
  select business_id, mother_id, count(*)::int as lifetime_births
  from public.breeding_records
  where status = 'confirmed' and birth_date is not null and mother_id is not null
  group by business_id, mother_id;

-- ---------------------------------------------------------------- audit_logs（追記専用・ハッシュ連鎖）
create table public.audit_logs (
  id bigint generated always as identity primary key,
  business_id uuid not null references public.businesses(id) on delete cascade,
  actor_id uuid not null,
  action text not null check (action in ('create','update','confirm','delete')),
  entity_type text not null,
  entity_id text not null,
  payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null,           -- ハッシュ計算に含めるため、エージェントが明示的に与える
  prev_hash text not null,                   -- 直前エントリの entry_hash（先頭は 64 個の '0'）
  entry_hash text not null unique,           -- sha256(prev_hash + 正規化した本文)
  constraint audit_hash_format check (prev_hash ~ '^[0-9a-f]{64}$' and entry_hash ~ '^[0-9a-f]{64}$')
);
-- 同じ prev_hash から2本の枝を作れない = 連鎖は常に一本道
create unique index audit_logs_chain_unique on public.audit_logs (business_id, prev_hash);
create index audit_logs_business_idx on public.audit_logs (business_id, id desc);

create or replace function public.audit_logs_immutable() returns trigger
language plpgsql as $$
begin
  raise exception 'audit_logs は追記専用です（% を拒否）', tg_op using errcode = '42501';
end $$;
create trigger audit_logs_no_update_delete before update or delete on public.audit_logs
  for each row execute function public.audit_logs_immutable();
create trigger audit_logs_no_truncate before truncate on public.audit_logs
  for each statement execute function public.audit_logs_immutable();

-- ---------------------------------------------------------------- report_submissions（定期報告の提出状態）
create table public.report_submissions (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  fiscal_year integer not null check (fiscal_year between 2000 and 2100), -- 4/1〜翌3/31
  status text not null default 'draft' check (status in ('draft','submitted')),
  summary jsonb,
  summary_digest text,
  confirmed_by uuid,
  confirmed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (business_id, fiscal_year),
  -- 承認ゲート: submitted は「誰が・いつ・どの集計内容を」承認したかが揃っている場合のみ
  constraint report_submitted_requires_approval check (
    status = 'draft' or (confirmed_by is not null and confirmed_at is not null
                         and summary_digest is not null and summary is not null))
);
create trigger report_submissions_updated_at before update on public.report_submissions
  for each row execute function public.set_updated_at();

-- 提出済みは変更・削除不可
create or replace function public.report_submitted_immutable() returns trigger
language plpgsql as $$
begin
  if old.status = 'submitted' then
    raise exception '提出済みの定期報告は変更できません' using errcode = '42501';
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end $$;
create trigger report_submitted_lock before update or delete on public.report_submissions
  for each row execute function public.report_submitted_immutable();

-- 'submitted' にできる唯一の経路。アプリ側では Report エージェントの承認ゲート通過後にのみ呼ぶ。
create or replace function public.submit_report_confirmed(
  p_business_id uuid, p_fiscal_year integer, p_summary jsonb, p_digest text
) returns public.report_submissions
language plpgsql security definer set search_path = public as $$
declare
  result public.report_submissions;
begin
  if auth.uid() is null or not public.owns_business(p_business_id) then
    raise exception '権限がありません' using errcode = '42501';
  end if;
  if p_digest is null or p_digest !~ '^[0-9a-f]{64}$' or p_summary is null then
    raise exception '承認された集計内容(digest)が必要です' using errcode = '22023';
  end if;
  insert into public.report_submissions
    (business_id, fiscal_year, status, summary, summary_digest, confirmed_by, confirmed_at)
  values (p_business_id, p_fiscal_year, 'draft', p_summary, p_digest, null, null)
  on conflict (business_id, fiscal_year) do update set summary = excluded.summary, summary_digest = excluded.summary_digest;
  -- 既に submitted なら上のトリガが例外を投げる
  update public.report_submissions
     set status = 'submitted', summary = p_summary, summary_digest = p_digest,
         confirmed_by = auth.uid(), confirmed_at = now()
   where business_id = p_business_id and fiscal_year = p_fiscal_year
  returning * into result;
  return result;
end $$;
revoke all on function public.submit_report_confirmed(uuid, integer, jsonb, text) from public;
grant execute on function public.submit_report_confirmed(uuid, integer, jsonb, text) to authenticated;

-- ---------------------------------------------------------------- RLS
alter table public.businesses enable row level security;
alter table public.animals enable row level security;
alter table public.care_records enable row level security;
alter table public.daily_logs enable row level security;
alter table public.breeding_records enable row level security;
alter table public.audit_logs enable row level security;
alter table public.report_submissions enable row level security;

-- businesses: 自分の事業所のみ（削除不可）
create policy businesses_select on public.businesses for select to authenticated using (owner_id = auth.uid());
create policy businesses_insert on public.businesses for insert to authenticated with check (owner_id = auth.uid());
create policy businesses_update on public.businesses for update to authenticated
  using (owner_id = auth.uid()) with check (owner_id = auth.uid());

-- 台帳テーブル（animals / care_records / daily_logs / breeding_records）: business 所有者のみ。DELETE ポリシーなし。
do $$
declare t text;
begin
  foreach t in array array['animals','care_records','daily_logs','breeding_records'] loop
    execute format('create policy %I on public.%I for select to authenticated using (public.owns_business(business_id))', t || '_select', t);
    execute format('create policy %I on public.%I for insert to authenticated with check (public.owns_business(business_id))', t || '_insert', t);
    execute format('create policy %I on public.%I for update to authenticated using (public.owns_business(business_id)) with check (public.owns_business(business_id))', t || '_update', t);
  end loop;
end $$;

-- audit_logs: SELECT と INSERT のみ。UPDATE/DELETE のポリシーは存在しない（＋トリガでも拒否）
create policy audit_logs_select on public.audit_logs for select to authenticated
  using (public.owns_business(business_id));
create policy audit_logs_insert on public.audit_logs for insert to authenticated
  with check (public.owns_business(business_id) and actor_id = auth.uid());

-- report_submissions: 読み取りと、draft 状態での作成・更新のみ。submitted への遷移は submit_report_confirmed() だけ。
create policy report_submissions_select on public.report_submissions for select to authenticated
  using (public.owns_business(business_id));
create policy report_submissions_insert on public.report_submissions for insert to authenticated
  with check (public.owns_business(business_id) and status = 'draft');
create policy report_submissions_update on public.report_submissions for update to authenticated
  using (public.owns_business(business_id) and status = 'draft')
  with check (public.owns_business(business_id) and status = 'draft');

-- 権限: anon には何も与えない
revoke all on all tables in schema public from anon;
grant select, insert, update on public.businesses, public.animals, public.care_records,
  public.daily_logs, public.breeding_records, public.report_submissions to authenticated;
grant select, insert on public.audit_logs to authenticated;
grant select on public.breeding_lifetime_births to authenticated;
