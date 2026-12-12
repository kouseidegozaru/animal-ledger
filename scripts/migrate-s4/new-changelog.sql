-- どうぶつ台帳 S4: 新DBの変更記録（計画書 付録B-3）。照合が緑になった後・書き込み再開の前（T+45分）に al_migrator で設置する。
-- 書き込み再開後に R4（旧への切り戻し）が必要になったとき、replay.mjs がこの記録を旧DBへ再生する。
-- 業務テーブル10個と Better Auth の user / account（新規登録・パスワード変更の書き戻し用）を記録する。
-- R4 の判断期限（翌営業開始）を過ぎたら new-changelog-remove.sql で撤去する。
-- トリガ名は "_" で始める: 同じテーブルの AFTER トリガは名前順に動くため、businesses_add_owner_member（owner の
-- business_members 行を作る）より先に businesses 行を記録させ、再生時に親→子の順になるようにする。
create schema if not exists _migration;
create table if not exists _migration.changelog (
  seq bigint generated always as identity primary key,
  txid bigint not null default txid_current(),
  at timestamptz not null default clock_timestamp(),
  table_name text not null,
  op text not null check (op in ('INSERT', 'UPDATE', 'DELETE')),
  pk jsonb not null,
  "row" jsonb
);
revoke all on schema _migration from public;
revoke all on _migration.changelog from public;

-- security definer: アプリ用ロール（al_app）に _migration への権限を与えずに記録させる
create or replace function _migration.log_change() returns trigger
language plpgsql security definer set search_path = pg_catalog, public as $$
begin
  if tg_op = 'DELETE' then
    insert into _migration.changelog (table_name, op, pk, "row") values (tg_table_name, tg_op, jsonb_build_object('id', old.id), null);
    return old;
  end if;
  insert into _migration.changelog (table_name, op, pk, "row") values (tg_table_name, tg_op, jsonb_build_object('id', new.id), to_jsonb(new));
  return new;
end $$;
revoke all on function _migration.log_change() from public;

do $$
declare t text;
begin
  foreach t in array array['businesses','animals','care_records','daily_logs','breeding_records','audit_logs',
                           'report_submissions','business_members','business_invites','subscriptions','user','account'] loop
    execute format('drop trigger if exists _migration_changelog on public.%I', t);
    execute format('create trigger _migration_changelog after insert or update or delete on public.%I
                    for each row execute function _migration.log_change()', t);
  end loop;
end $$;

-- 確認: 12 であること
select count(*) as changelog_triggers from pg_trigger where tgname = '_migration_changelog';
