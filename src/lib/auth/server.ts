// 認証とデータアクセスの入口（サーバ専用）。PlanetScale Postgres（Hyperdrive 経由）+ Better Auth。
// 画面・Server Action はここだけを呼ぶ。
import { cache } from "react";
import { cookies, headers } from "next/headers";
import { PostgresJSDialect } from "kysely-postgres-js";
import { PgAccountDb, PgSystemDb } from "../db/pg";
import { getExecutor, getPostgres } from "../db/connection";
import type { AccountDb, AppUser, SystemDb } from "../db/types";
import { createAuth, type Auth } from "./better-auth";
import { resendMailer } from "../mail";
import { applySetCookieHeaders, type CookieWriter } from "./cookies";

// ---------------------------------------------------------------- Better Auth
function authBaseURL(): string {
  const url = process.env.BETTER_AUTH_URL || process.env.NEXT_PUBLIC_SITE_URL;
  if (!url) throw new Error("BETTER_AUTH_URL（または NEXT_PUBLIC_SITE_URL）が設定されていません");
  return url;
}

/** リクエスト単位の Better Auth（Workers では DB 接続をリクエスト間で共有できないため） */
export const getAuth = cache(async (): Promise<Auth> => {
  const secret = process.env.BETTER_AUTH_SECRET;
  if (!secret) throw new Error("BETTER_AUTH_SECRET が設定されていません");
  return createAuth({
    dialect: new PostgresJSDialect({ postgres: await getPostgres() }),
    baseURL: authBaseURL(),
    secret,
    mailer: resendMailer(),
  });
});

/** 受け取ったリクエストのヘッダのうち、Better Auth に渡すもの（Cookie・接続元 IP・UA） */
const FORWARD_HEADERS = ["cookie", "cf-connecting-ip", "user-agent", "accept-language"];

/**
 * Better Auth のエンドポイントを HTTP ハンドラ経由で呼ぶ（Server Action から使う）。
 * auth.api.* の直接呼び出しではレート制限が効かないため、必ずハンドラを通す。応答の Set-Cookie は Next の cookies() に反映する。
 */
export async function callAuthEndpoint(path: string, body: unknown): Promise<{ status: number; json: Record<string, unknown> | null }> {
  const auth = await getAuth();
  const h = await headers();
  const base = authBaseURL();
  const fwd = new Headers({ "content-type": "application/json", origin: new URL(base).origin });
  for (const k of FORWARD_HEADERS) {
    const v = h.get(k);
    if (v) fwd.set(k, v);
  }
  const res = await auth.handler(new Request(new URL(`/api/auth${path}`, base), { method: "POST", headers: fwd, body: JSON.stringify(body) }));
  const jar = await cookies();
  applySetCookieHeaders(res.headers.getSetCookie(), jar as unknown as CookieWriter);
  const text = await res.text();
  let json: Record<string, unknown> | null = null;
  try {
    json = text ? (JSON.parse(text) as Record<string, unknown>) : null;
  } catch {
    json = null;
  }
  return { status: res.status, json };
}

// ---------------------------------------------------------------- ログイン中のユーザー
/** ログイン中のユーザー（未ログインなら null）。接続できない場合も null（保守的） */
export const getSessionUser = cache(async (): Promise<AppUser | null> => {
  try {
    const auth = await getAuth();
    const s = await auth.api.getSession({ headers: await headers() });
    return s?.user ? { id: s.user.id, email: s.user.email ?? null } : null;
  } catch (e) {
    console.error("getSession failed", e);
    return null;
  }
});

/** ログイン中ユーザーのデータアクセス（未ログインなら null） */
export const getAccountDb = cache(async (): Promise<AccountDb | null> => {
  const user = await getSessionUser();
  if (!user) return null;
  return new PgAccountDb(await getExecutor(), user);
});

/** Webhook 用（ユーザーに依らない書き込み）。接続先が設定されていなければ例外 */
export async function getSystemDb(): Promise<SystemDb> {
  return new PgSystemDb(await getExecutor());
}

// ---------------------------------------------------------------- ログイン・登録・ログアウト・パスワード再設定
export type SignInResult = { ok: true } | { ok: false; reason: "invalid" | "unverified" | "rate_limited" | "error" };

export async function signInWithPassword(email: string, password: string): Promise<SignInResult> {
  const { status } = await callAuthEndpoint("/sign-in/email", { email, password, rememberMe: true });
  if (status === 200) return { ok: true };
  if (status === 403) return { ok: false, reason: "unverified" }; // sendOnSignIn で確認メールを再送済み
  if (status === 429) return { ok: false, reason: "rate_limited" };
  if (status === 401 || status === 400) return { ok: false, reason: "invalid" };
  return { ok: false, reason: "error" };
}

/** 成功時はメール確認待ち（autoSignIn: false のため、登録直後はログインしない） */
export type SignUpResult = { ok: true } | { ok: false; message: string };

/** callbackPath: 確認メールのリンクを開いた後に戻るサイト内パス */
export async function signUpWithPassword(email: string, password: string, callbackPath: string): Promise<SignUpResult> {
  const { status, json } = await callAuthEndpoint("/sign-up/email", {
    email, password, name: email.split("@")[0] || email, callbackURL: callbackPath,
  });
  if (status === 200) return { ok: true };
  if (status === 429) return { ok: false, message: "短時間に操作が集中しています。しばらく待ってからお試しください" };
  const msg = typeof json?.message === "string" ? json.message : `エラー（${status}）`;
  return { ok: false, message: msg };
}

export async function signOutCurrent(): Promise<void> {
  await callAuthEndpoint("/sign-out", {});
}

/** 登録の有無にかかわらず同じ結果を返す（列挙対策は Better Auth 側） */
export async function requestPasswordReset(email: string): Promise<{ ok: boolean; rateLimited?: boolean }> {
  const { status } = await callAuthEndpoint("/request-password-reset", { email, redirectTo: "/reset-password" });
  return { ok: status === 200, rateLimited: status === 429 };
}

export async function resetPassword(token: string, newPassword: string): Promise<{ ok: boolean; message?: string }> {
  const { status, json } = await callAuthEndpoint("/reset-password", { token, newPassword });
  if (status === 200) return { ok: true };
  return { ok: false, message: typeof json?.message === "string" ? json.message : undefined };
}
