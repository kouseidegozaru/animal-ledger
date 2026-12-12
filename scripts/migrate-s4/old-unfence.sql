-- どうぶつ台帳 S4: 旧DB（Supabase）の封鎖解除。ロールバック（R2/R3）のときだけ使う。old-fence.sql の逆。
\set ON_ERROR_STOP on
begin;
do $$
declare t text; r record;
begin
  foreach t in array array['businesses','animals','care_records','daily_logs','breeding_records','audit_logs',
                           'report_submissions','business_members','business_invites','subscriptions'] loop
    execute format('drop trigger if exists zz_migration_fence on public.%I', t);
  end loop;
  -- 封鎖前に持っていた書き込み権限だけを戻す
  for r in select * from _migration.acl_snapshot
            where grantee in ('anon','authenticated') and privilege_type in ('INSERT','UPDATE','DELETE','TRUNCATE') loop
    execute format('grant %s on public.%I to %I', r.privilege_type, r.relname, r.grantee);
  end loop;
end $$;
commit;
select count(*) as fence_triggers_left from pg_trigger where tgname = 'zz_migration_fence';
