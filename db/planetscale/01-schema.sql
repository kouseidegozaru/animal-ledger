-- どうぶつ台帳: PlanetScale Postgres（移行先）の pre-data スキーマ
--
-- supabase/migrations/0001〜0004 を適用した最終形と「列の並び・型・CHECK・既定値（auth.uid() 以外）」を一致させる。
-- 移行時は このファイル → pg_restore --data-only → 認証取り込み → 02-post-data.sql → 03-grants.sql の順に流す。
-- 新規の空DB（開発・テスト）では 01 → 02 → 03 をそのまま流せばよい。
--
-- Supabase 版との違い（意図したもの）:
--  * RLS・ポリシー・auth.uid() は使わない。認可はアプリ層（src/lib/db/pg.ts）が全クエリに
--    app_has_business_access / app_is_business_owner の述語を付けて行う。
--  * created_by の既定値 auth.uid() は無し（アプリが明示的に入れる）。
--  * auth.users への外部キーは Better Auth の public."user" への外部キーに置き換える（02-post-data.sql）。
--  * submit_report_confirmed / accept_business_invite / has_business_access などの security definer 関数は
--    作らない（同じ規則をアプリ層のトランザクションで実装）。
--  * 不変ガード（監査ログの追記専用トリガ、提出済み報告のロック、確定行の CHECK）は 02-post-data.sql で同じものを作る。

set check_function_bodies = false;

-- ---------------------------------------------------------------- Better Auth（generateId: "uuid"）
-- Better Auth 1.7.30 の getMigrations が「差分なし」になることを src/lib/auth/better-auth.test.ts で確認している。
create table if not exists public."user" (
  "id" uuid primary key default gen_random_uuid(),
  "name" text not null,
  "email" text not null unique,
  "emailVerified" boolean not null,
  "image" text,
  "createdAt" timestamptz not null default current_timestamp,
  "updatedAt" timestamptz not null default current_timestamp
);

create table if not exists public."session" (
  "id" uuid primary key default gen_random_uuid(),
  "expiresAt" timestamptz not null,
  "token" text not null unique,
  "createdAt" timestamptz not null default current_timestamp,
  "updatedAt" timestamptz not null,
  "ipAddress" text,
  "userAgent" text,
  "userId" uuid not null references public."user" ("id") on delete cascade
);
create index if not exists "session_userId_idx" on public."session" ("userId");

create table if not exists public."account" (
  "id" uuid primary key default gen_random_uuid(),
  "accountId" text not null,
  "providerId" text not null,
  "userId" uuid not null references public."user" ("id") on delete cascade,
  "accessToken" text,
  "refreshToken" text,
  "idToken" text,
  "accessTokenExpiresAt" timestamptz,
  "refreshTokenExpiresAt" timestamptz,
  "scope" text,
  "password" text,
  "createdAt" timestamptz not null default current_timestamp,
  "updatedAt" timestamptz not null
);
create index if not exists "account_userId_idx" on public."account" ("userId");

create table if not exists public."verification" (
  "id" uuid primary key default gen_random_uuid(),
  "identifier" text not null,
  "value" text not null,
  "expiresAt" timestamptz not null,
  "createdAt" timestamptz not null default current_timestamp,
  "updatedAt" timestamptz not null default current_timestamp
);
create index if not exists "verification_identifier_idx" on public."verification" ("identifier");

-- レート制限（Workers では isolate ごとのメモリが共有されないため database ストレージを使う）
create table if not exists public."rateLimit" (
  "id" uuid primary key default gen_random_uuid(),
  "key" text not null unique,
  "count" integer not null,
  "lastRequest" bigint not null
);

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
  owner_id uuid not null,
  name text not null check (length(btrim(name)) > 0),
  registration_number text,
  prefecture text,
  business_types text[] not null default '{}'
    check (business_types <@ array['boarding','sales','rental','exhibition','training','acquired_care']::text[]),
  handler_name text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------- animals
create table public.animals (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null,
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
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint animals_confirmed_complete check (status = 'draft' or (name is not null and species is not null))
);

-- ---------------------------------------------------------------- care_records
create table public.care_records (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null,
  record_date date,
  animal_id uuid,
  animal_name text,
  animal_species text,
  counterparty_name text,
  record_type text check (record_type in
    ('boarding_start','boarding_end','sale','rental','exhibition','training','acquisition')),
  content text,
  retain_until date,
  status text not null default 'draft' check (status in ('draft','confirmed')),
  issues jsonb not null default '[]'::jsonb,
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint care_records_species_chk check (animal_species is null or animal_species in ('dog','cat','other_mammal','bird','reptile')),
  constraint care_records_confirmed_complete check (
    status = 'draft' or (
      record_date is not null and record_type is not null and counterparty_name is not null
      and retain_until is not null and (animal_id is not null or (animal_name is not null and animal_species is not null))
    ))
);

-- ---------------------------------------------------------------- daily_logs
create table public.daily_logs (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null,
  log_date date,
  cleaned boolean not null default false,
  disinfected boolean not null default false,
  patrolled boolean not null default false,
  performed_by text,
  abnormality_notes text,
  retain_until date,
  status text not null default 'draft' check (status in ('draft','confirmed')),
  issues jsonb not null default '[]'::jsonb,
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint daily_logs_confirmed_complete check (
    status = 'draft' or (log_date is not null and performed_by is not null and retain_until is not null))
);

-- ---------------------------------------------------------------- breeding_records（0002 の2列は末尾）
create table public.breeding_records (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null,
  mother_id uuid,
  mating_date date,
  sire_name text,
  birth_date date,
  litter_size integer check (litter_size is null or litter_size >= 0),
  cesarean boolean not null default false,
  vet_certificate boolean not null default false,
  notes text,
  retain_until date,
  status text not null default 'draft' check (status in ('draft','confirmed')),
  issues jsonb not null default '[]'::jsonb,
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  vet_diagnosis_note text,
  age_exception_proof boolean not null default false,
  constraint breeding_confirmed_complete check (
    status = 'draft' or (
      mother_id is not null and (mating_date is not null or birth_date is not null) and retain_until is not null))
);

create view public.breeding_lifetime_births as
  select business_id, mother_id, count(*)::int as lifetime_births
  from public.breeding_records
  where status = 'confirmed' and birth_date is not null and mother_id is not null
  group by business_id, mother_id;

-- ---------------------------------------------------------------- audit_logs（追記専用・ハッシュ連鎖）
-- id は identity。pg_restore（COPY）は明示値をそのまま入れ、SEQUENCE SET で採番位置も復元される。
create table public.audit_logs (
  id bigint generated always as identity primary key,
  business_id uuid not null,
  actor_id uuid not null,
  action text not null check (action in ('create','update','confirm','delete')),
  entity_type text not null,
  entity_id text not null,
  payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null,
  prev_hash text not null,
  entry_hash text not null,
  constraint audit_hash_format check (prev_hash ~ '^[0-9a-f]{64}$' and entry_hash ~ '^[0-9a-f]{64}$')
);

-- ---------------------------------------------------------------- report_submissions
create table public.report_submissions (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null,
  fiscal_year integer not null check (fiscal_year between 2000 and 2100),
  status text not null default 'draft' check (status in ('draft','submitted')),
  summary jsonb,
  summary_digest text,
  confirmed_by uuid,
  confirmed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint report_submitted_requires_approval check (
    status = 'draft' or (confirmed_by is not null and confirmed_at is not null
                         and summary_digest is not null and summary is not null))
);

-- ---------------------------------------------------------------- business_members / business_invites（0003）
create table public.business_members (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null,
  user_id uuid not null,
  role text not null check (role in ('owner','staff')),
  invited_email text,
  created_at timestamptz not null default now()
);

create table public.business_invites (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null,
  email text not null,
  role text not null default 'staff' check (role in ('owner','staff')),
  token uuid not null default gen_random_uuid(),
  status text not null default 'pending' check (status in ('pending','accepted','revoked')),
  created_by uuid,
  expires_at timestamptz not null default (now() + interval '7 days'),
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------- subscriptions（0004）
create table public.subscriptions (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null,
  stripe_customer_id text,
  stripe_subscription_id text,
  status text,
  trial_end timestamptz,
  current_period_end timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------- 認可の述語（RLS の has_business_access / is_business_owner と同じ規則）
-- auth.uid() の代わりに、アプリが自分のユーザー ID を引数で渡す。
create or replace function public.app_has_business_access(b uuid, u uuid) returns boolean
language sql stable as $$
  select u is not null and (
    exists (select 1 from public.businesses where id = b and owner_id = u)
    or exists (select 1 from public.business_members where business_id = b and user_id = u));
$$;

create or replace function public.app_is_business_owner(b uuid, u uuid) returns boolean
language sql stable as $$
  select u is not null and (
    exists (select 1 from public.businesses where id = b and owner_id = u)
    or exists (select 1 from public.business_members where business_id = b and user_id = u and role = 'owner'));
$$;
