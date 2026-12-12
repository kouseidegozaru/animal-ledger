-- どうぶつ台帳 S4: 変更記録の撤去（R4 の判断期限を過ぎ、fix-forward に移ってから）。記録そのものは残す（監査用。不要になったら schema ごと削除）。
do $$
declare t text;
begin
  foreach t in array array['businesses','animals','care_records','daily_logs','breeding_records','audit_logs',
                           'report_submissions','business_members','business_invites','subscriptions','user','account'] loop
    execute format('drop trigger if exists _migration_changelog on public.%I', t);
  end loop;
end $$;
select count(*) as changelog_triggers_left from pg_trigger where tgname = '_migration_changelog';
