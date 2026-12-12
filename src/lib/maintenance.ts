// 読み取り専用モード（インフラ移行 S0。S4 の凍結「層1」）。
//   MAINTENANCE_READONLY=1（true / on / yes も可）… 書き込み系の操作を止めて案内を出す。閲覧・CSV 出力・ログイン・ログアウトは可
//   未設定・空・それ以外の値 … 通常どおり（既定）
// 実行時に読むので、オン・オフは Worker の変数変更＋再デプロイだけで済む（再ビルド不要。NEXT_PUBLIC_* に依存しない）。
// 止めるもの: 台帳の記録・CSV 取り込み・事業所設定・メンバー招待/削除・定期報告の提出・招待の承諾・新規登録・
// パスワード再設定・決済（Checkout/Portal）・Better Auth の書き込み系エンドポイント・Stripe Webhook（503 で Stripe に再送させる）。
import { redirect } from "next/navigation";

const TRUTHY = new Set(["1", "true", "on", "yes"]);

export function isMaintenanceReadOnly(env: Record<string, string | undefined> = process.env): boolean {
  return TRUTHY.has(env.MAINTENANCE_READONLY?.trim().toLowerCase() ?? "");
}

export const MAINTENANCE_MESSAGE =
  "ただいまシステムのメンテナンス中のため、記録の保存・変更はできません（閲覧と CSV 出力はご利用いただけます）。終了までしばらくお待ちください。";

export class MaintenanceReadOnlyError extends Error {
  constructor() {
    super(MAINTENANCE_MESSAGE);
    this.name = "MaintenanceReadOnlyError";
  }
}

/** パスにクエリ（key=value）を足す。既にクエリがあれば & でつなぐ */
export function withQuery(path: string, key: string, value: string): string {
  return `${path}${path.includes("?") ? "&" : "?"}${key}=${encodeURIComponent(value)}`;
}

/** Server Action の先頭で呼ぶ: 読み取り専用モードなら back へ案内付き（?error=）で戻す */
export function blockWritesInMaintenance(back: string): void {
  if (isMaintenanceReadOnly()) redirect(withQuery(back, "error", MAINTENANCE_MESSAGE));
}

/** 書き込み処理の最下層用（Server Action の取りこぼし対策）: 読み取り専用モードなら例外 */
export function assertWritable(): void {
  if (isMaintenanceReadOnly()) throw new MaintenanceReadOnlyError();
}

// Better Auth（/api/auth/*）のうち、読み取り専用モードでも通すもの。ログイン・ログアウト・セッション確認と、
// メール確認（emailVerified の更新のみ。R4 の変更記録の対象）。それ以外（登録・再設定・ユーザー更新・削除など）は 503。
const AUTH_ALLOWED_IN_MAINTENANCE = ["/sign-in/email", "/sign-out", "/get-session", "/verify-email", "/ok", "/error"];

export function authEndpointAllowedInMaintenance(pathname: string): boolean {
  const p = pathname.replace(/^\/api\/auth/, "").replace(/\/+$/, "") || "/";
  return AUTH_ALLOWED_IN_MAINTENANCE.includes(p);
}
