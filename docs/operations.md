# 運用メモ

## 監視（Sentry）
- Sentry はエラー監視の位置づけです（`@sentry/nextjs`）。サーバ（`SENTRY_DSN`）とブラウザ（`NEXT_PUBLIC_SENTRY_DSN`）で別々に有効化します。
- **DSN が未設定なら完全に無効**で、ビルド・動作に影響しません。DSN を Vercel の環境変数に設定して再デプロイすると有効になります。
- 個人情報保護のため `dataCollection` でユーザー情報・cookie・ヘッダ・リクエスト本文・クエリを収集しない設定・パフォーマンス計測なし（`tracesSampleRate: 0`）で送信します。ソースマップのアップロードは未設定です（必要になったら `withSentryConfig` と `SENTRY_AUTH_TOKEN` を追加）。
- Uptime 監視: Sentry プロジェクトの作成後に、Sentry の Uptime Monitoring でトップページ（`/`）と `/login` の死活監視を追加し、通知先を設定します（プロジェクト作成前は未設定）。

## バックアップ
- データは Supabase（Postgres）に保存されます。**Supabase Pro の自動バックアップ（日次）が前提**です。無料プランでは自動バックアップが使えないため、本番運用は Pro プランで行ってください。
- 台帳データは、アプリの「立入出力」から期間指定の CSV としても保全できます（利用者・運営どちらも、定期的な出力で手元に控えを残せます）。
- 復旧が必要になったら、Supabase ダッシュボードの Backups から復元します（復元前に現状の DB をエクスポートしておく）。

## 障害時の確認先
1. Vercel: デプロイ状態（直近のデプロイが失敗・ロールバック対象でないか）と Functions のログ。
2. Supabase: [Supabase Status](https://status.supabase.com/) とダッシュボードの Logs（Auth / Postgres）。
3. Stripe（課金まわり）: ダッシュボードの Webhook の配信履歴（失敗は再送可能）。`STRIPE_WEBHOOK_SECRET` 未設定時は Webhook が 503 を返します。
4. Sentry（有効な場合）: 直近のエラーと発生ページ。
