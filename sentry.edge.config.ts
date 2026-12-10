// Sentry（Edge: proxy など）。SENTRY_DSN が設定されている場合のみ有効。未設定なら何もしない。
import * as Sentry from "@sentry/nextjs";

const dsn = process.env.SENTRY_DSN;
if (dsn) {
  Sentry.init({
    dsn,
    environment: process.env.VERCEL_ENV ?? process.env.NODE_ENV,
    tracesSampleRate: 0, // まずはエラー監視のみ（パフォーマンス計測はしない）
    // 台帳は個人情報（飼い主氏名・動物情報）を含むため、既定で収集されるユーザー情報・cookie・ヘッダ・本文・クエリを送らない
    dataCollection: { userInfo: false, cookies: false, httpHeaders: false, httpBodies: [], urlQueryParams: false },
  });
}
