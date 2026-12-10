import * as Sentry from "@sentry/nextjs";

// Sentry の初期化（DSN 未設定なら各 config は何もしない）
export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") await import("../sentry.server.config");
  if (process.env.NEXT_RUNTIME === "edge") await import("../sentry.edge.config");
}

// Server Components / Route Handlers / Server Actions のエラーを捕捉（未初期化なら no-op）
export const onRequestError = Sentry.captureRequestError;
