-- どうぶつ台帳: PlanetScale Postgres の post-data（データ投入「後」に流す）
-- 一意制約・外部キー・索引・トリガ。外部キーはここで検証されるため、孤児行があればこのファイルが失敗する（＝移行中止の合図）。
-- add_owner_member トリガをデータ投入後に作るのは、復元時に business_members の行と二重になるのを避けるため。

-- ---------------------------------------------------------------- 一意制約
alter table public.businesses add constraint businesses_owner_id_key unique (owner_id); -- v0.1: 1ユーザー=1事業所
alter table public.audit_logs add constraint audit_logs_entry_hash_key unique (entry_hash);
alter table public.report_submissions add constraint report_submissions_business_id_fiscal_year_key unique (business_id, fiscal_year);
alter table public.business_members add constraint business_members_business_id_user_id_key unique (business_id, user_id);
alter table public.business_invites add constraint business_invites_token_key unique (token);
alter table public.subscriptions add constraint subscriptions_business_id_key unique (business_id);
alter table public.subscriptions add constraint subscriptions_stripe_customer_id_key unique (stripe_customer_id);
alter table public.subscriptions add constraint subscriptions_stripe_subscription_id_key unique (stripe_subscription_id);

-- ---------------------------------------------------------------- 外部キー（auth.users → public."user"）
alter table public.businesses add constraint businesses_owner_id_fkey
  foreign key (owner_id) references public."user" (id) on delete cascade;
alter table public.business_members add constraint business_members_user_id_fkey
  foreign key (user_id) references public."user" (id) on delete cascade;

alter table public.animals add constraint animals_business_id_fkey
  foreign key (business_id) references public.businesses (id) on delete cascade;
alter table public.care_records add constraint care_records_business_id_fkey
  foreign key (business_id) references public.businesses (id) on delete cascade;
alter table public.care_records add constraint care_records_animal_id_fkey
  foreign key (animal_id) references public.animals (id) on delete restrict;
alter table public.daily_logs add constraint daily_logs_business_id_fkey
  foreign key (business_id) references public.businesses (id) on delete cascade;
alter table public.breeding_records add constraint breeding_records_business_id_fkey
  foreign key (business_id) references public.businesses (id) on delete cascade;
alter table public.breeding_records add constraint breeding_records_mother_id_fkey
  foreign key (mother_id) references public.animals (id) on delete restrict;
alter table public.audit_logs add constraint audit_logs_business_id_fkey
  foreign key (business_id) references public.businesses (id) on delete cascade;
alter table public.report_submissions add constraint report_submissions_business_id_fkey
  foreign key (business_id) references public.businesses (id) on delete cascade;
alter table public.business_members add constraint business_members_business_id_fkey
  foreign key (business_id) references public.businesses (id) on delete cascade;
alter table public.business_invites add constraint business_invites_business_id_fkey
  foreign key (business_id) references public.businesses (id) on delete cascade;
alter table public.subscriptions add constraint subscriptions_business_id_fkey
  foreign key (business_id) references public.businesses (id) on delete cascade;

-- ---------------------------------------------------------------- 索引（Supabase 版と同名・同定義）
create index animals_business_idx on public.animals (business_id);
create index care_records_business_date_idx on public.care_records (business_id, record_date);
create index daily_logs_business_date_idx on public.daily_logs (business_id, log_date);
create index breeding_business_idx on public.breeding_records (business_id, mother_id);
create unique index audit_logs_chain_unique on public.audit_logs (business_id, prev_hash); -- 連鎖は常に一本道
create index audit_logs_business_idx on public.audit_logs (business_id, id desc);
create index business_members_user_idx on public.business_members (user_id);
create index business_invites_business_idx on public.business_invites (business_id);

-- ---------------------------------------------------------------- updated_at
create trigger businesses_updated_at before update on public.businesses
  for each row execute function public.set_updated_at();
create trigger animals_updated_at before update on public.animals
  for each row execute function public.set_updated_at();
create trigger care_records_updated_at before update on public.care_records
  for each row execute function public.set_updated_at();
create trigger daily_logs_updated_at before update on public.daily_logs
  for each row execute function public.set_updated_at();
create trigger breeding_updated_at before update on public.breeding_records
  for each row execute function public.set_updated_at();
create trigger report_submissions_updated_at before update on public.report_submissions
  for each row execute function public.set_updated_at();
create trigger subscriptions_updated_at before update on public.subscriptions
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------- 不変ガード（Supabase 版と同じ）
create or replace function public.audit_logs_immutable() returns trigger
language plpgsql as $$
begin
  raise exception 'audit_logs は追記専用です（% を拒否）', tg_op using errcode = '42501';
end $$;
create trigger audit_logs_no_update_delete before update or delete on public.audit_logs
  for each row execute function public.audit_logs_immutable();
create trigger audit_logs_no_truncate before truncate on public.audit_logs
  for each statement execute function public.audit_logs_immutable();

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

-- 新規事業所の owner を自動で members に入れる（0003 と同じ）
create or replace function public.add_owner_member() returns trigger
language plpgsql as $$
begin
  insert into public.business_members (business_id, user_id, role)
  values (new.id, new.owner_id, 'owner')
  on conflict (business_id, user_id) do nothing;
  return new;
end $$;
create trigger businesses_add_owner_member after insert on public.businesses
  for each row execute function public.add_owner_member();
