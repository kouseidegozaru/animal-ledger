// Better Auth の設定（APP_BACKEND=planetscale）。フェーズ1の認証プロトタイプ（phase1/auth-proto.md）の方式:
//   * Supabase の auth.users を UUID のまま public."user" へ、bcrypt ハッシュを加工せず account.password へ取り込む
//     （account.providerId='credential'、account.accountId = userId）。
//   * password.verify を bcryptjs で差し替え、パスワード変更なしでログインできる。
//   * email_confirmed_at → emailVerified。未確認ユーザーはログイン不可（403）で、確認メールを再送する。
// DB とメールは引数で受け取る（本番: postgres.js + Hyperdrive / Resend、テスト: PGlite + 送信内容の記録）。
import { betterAuth } from "better-auth";
import type { Dialect } from "kysely";
import { hashPassword, MAX_PASSWORD_LENGTH, verifyPassword } from "./password";
import { resetPasswordMail, verificationMail, type Mailer } from "../mail";

export interface AuthDeps {
  dialect: Dialect;
  baseURL: string;
  secret: string;
  mailer: Mailer;
  /** レート制限を無効にする（テスト専用） */
  disableRateLimit?: boolean;
}

export const SESSION_DAYS = 30;

export function createAuth(deps: AuthDeps) {
  return betterAuth({
    appName: "どうぶつ台帳",
    baseURL: deps.baseURL,
    basePath: "/api/auth",
    secret: deps.secret,
    trustedOrigins: [new URL(deps.baseURL).origin],
    database: { dialect: deps.dialect, type: "postgres" },
    emailAndPassword: {
      enabled: true,
      requireEmailVerification: true,
      minPasswordLength: 8, // 新規登録・変更時の下限（既存ユーザーのログインには影響しない）
      maxPasswordLength: MAX_PASSWORD_LENGTH,
      autoSignIn: false,
      password: { hash: hashPassword, verify: verifyPassword },
      resetPasswordTokenExpiresIn: 60 * 60,
      revokeSessionsOnPasswordReset: true,
      sendResetPassword: async ({ user, url }) => deps.mailer(resetPasswordMail(user.email, url)),
    },
    emailVerification: {
      sendOnSignUp: true,
      sendOnSignIn: true, // 旧 Supabase の確認リンクは無効になるため、未確認ユーザーがログインを試みたら送り直す
      autoSignInAfterVerification: true,
      expiresIn: 24 * 60 * 60,
      sendVerificationEmail: async ({ user, url }) => deps.mailer(verificationMail(user.email, url)),
    },
    session: {
      expiresIn: SESSION_DAYS * 24 * 60 * 60,
      updateAge: 24 * 60 * 60,
    },
    rateLimit: {
      enabled: !deps.disableRateLimit,
      storage: "database", // Workers では isolate ごとのメモリが共有されないため DB に置く
      window: 60,
      max: 100,
      customRules: {
        "/sign-in/email": { window: 60, max: 10 },
        "/sign-up/email": { window: 60, max: 5 },
        "/request-password-reset": { window: 60, max: 3 },
        "/reset-password": { window: 60, max: 10 },
      },
    },
    advanced: {
      database: { generateId: "uuid" },
      // Cloudflare が付ける接続元 IP（クライアントからは偽装できない）
      ipAddress: { ipAddressHeaders: ["cf-connecting-ip"] },
    },
  });
}

export type Auth = ReturnType<typeof createAuth>;
