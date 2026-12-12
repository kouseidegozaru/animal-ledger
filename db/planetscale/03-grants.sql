-- どうぶつ台帳: アプリ用ロールの権限（計画書 §3.9 の命名。ロール自体の作成とパスワード設定は 00-roles.sql.template）
-- Web 経路（Hyperdrive）は al_app で接続する。DML のみ・DDL 不可・TRUNCATE 不可。
-- 監査ログは SELECT/INSERT のみ（UPDATE/DELETE はトリガでも拒否）。業務テーブルに DELETE は与えない
-- （business_members のメンバー削除だけ例外。Supabase 版の RLS と同じ）。

revoke all on all tables in schema public from public;
revoke all on all sequences in schema public from public;
revoke all on all functions in schema public from public;

grant usage on schema public to al_app;

-- 業務テーブル
grant select, insert, update on public.businesses, public.animals, public.care_records,
  public.daily_logs, public.breeding_records, public.report_submissions,
  public.business_invites, public.subscriptions to al_app;
grant select, insert, update, delete on public.business_members to al_app;
grant select, insert on public.audit_logs to al_app;
grant select on public.breeding_lifetime_births to al_app;

-- Better Auth
grant select, insert, update, delete on public."user", public."session", public."account",
  public."verification", public."rateLimit" to al_app;

grant execute on function public.app_has_business_access(uuid, uuid), public.app_is_business_owner(uuid, uuid) to al_app;
