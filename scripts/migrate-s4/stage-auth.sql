-- 新DBに旧 auth.users の取り込み用ステージング表を作る（import-auth.sql の入力）。取り込み後に migrate.sh が削除する。
create schema if not exists _migration;
create table _migration.auth_users (
  id uuid primary key,
  email text,
  encrypted_password text,
  email_confirmed_at timestamptz,
  raw_user_meta_data jsonb,
  created_at timestamptz,
  updated_at timestamptz,
  deleted_at timestamptz,
  is_sso_user boolean,
  is_anonymous boolean,
  banned_until timestamptz
);
