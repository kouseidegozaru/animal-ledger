-- どうぶつ台帳 S4: 旧DB（Supabase）の封鎖（計画書 §3.3 層3）。凍結開始（T+5分）に postgres ロールで実行する。
-- 業務テーブル全部に文レベルのトリガを付け、INSERT/UPDATE/DELETE/TRUNCATE を errcode 25006 で拒否する。
-- あわせて anon/authenticated から書き込み権限を外す（外す前の ACL を _migration.acl_snapshot に保存し、old-unfence.sql で元に戻す）。
-- auth スキーマは封鎖しない（Supabase Auth の内部書き込みは移行対象外。新規登録は凍結中はアプリ側で止まる）。
\set ON_ERROR_STOP on
begin;
create schema if not exists _migration;

create or replace function _migration.fence() returns trigger
language plpgsql as $$
begin
  raise exception 'migration fence: % on %.% is blocked (S4 cutover)', tg_op, tg_table_schema, tg_table_name
    using errcode = '25006';
end $$;

create table if not exists _migration.acl_snapshot as
  select c.relname::text as relname,
         case when a.grantee = 0 then 'public' else pg_get_userbyid(a.grantee) end as grantee,
         a.privilege_type
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    cross join lateral aclexplode(c.relacl) a
   where n.nspname = 'public' and c.relkind = 'r'
     and c.relname in ('businesses','animals','care_records','daily_logs','breeding_records','audit_logs',
                       'report_submissions','business_members','business_invites','subscriptions');

do $$
declare t text;
begin
  foreach t in array array['businesses','animals','care_records','daily_logs','breeding_records','audit_logs',
                           'report_submissions','business_members','business_invites','subscriptions'] loop
    execute format('drop trigger if exists zz_migration_fence on public.%I', t);
    execute format('create trigger zz_migration_fence before insert or update or delete or truncate on public.%I
                    for each statement execute function _migration.fence()', t);
    execute format('revoke insert, update, delete, truncate on public.%I from anon, authenticated', t);
  end loop;
end $$;
commit;

-- 確認: 10 であること
select count(*) as fence_triggers from pg_trigger where tgname = 'zz_migration_fence';
