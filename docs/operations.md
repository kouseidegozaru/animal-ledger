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

## サポート窓口（#9、2026-12-10 設定完了）
- 公開連絡先は `support@animal-ledger.app`（ヘルプページ `/help` に掲載）。
- 受信: ImprovMX（animalledger@gmail.com 登録のアカウント）で `support@` と全アドレス受け（`*`）を専用 Gmail `animalledger@gmail.com` へ転送。DNS は Vercel 管理で MX 2件（mx1/mx2.improvmx.com）と SPF TXT（ImprovMX + Google）。
- 返信: 同 Gmail の send-as で `support@animal-ledger.app` 名義（表示名「どうぶつ台帳サポート」、デフォルト差出人、受信アドレスから返信）。送信経路は Gmail 方式（smtp.gmail.com + アプリパスワード）。ImprovMX の SMTP は Premium 限定のため不採用。この方式はメール認証（DKIM/DMARC）が完全ではなく、相手先により迷惑メール扱い・拒否の可能性がある。問題が出たら Resend SMTP 方式（one-salon と同じ）へ切り替える。
- 見守り: 専用 Gmail を15分ごと（夜22時〜朝5時休止）に確認し、新しい問い合わせは調査のうえ返信文案を下書き保存して運営へ通知する。送信は運営の承認後。
- 障害・メンテナンス時の案内: ヘルプページ `/help` に告知を掲示する。影響が大きい場合はトップページにも告知を出す。

## 障害時の確認先
1. Vercel: デプロイ状態（直近のデプロイが失敗・ロールバック対象でないか）と Functions のログ。
2. Supabase: [Supabase Status](https://status.supabase.com/) とダッシュボードの Logs（Auth / Postgres）。
3. Stripe（課金まわり）: ダッシュボードの Webhook の配信履歴（失敗は再送可能）。`STRIPE_WEBHOOK_SECRET` 未設定時は Webhook が 503 を返します。
4. Sentry（有効な場合）: 直近のエラーと発生ページ。
