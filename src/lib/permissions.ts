// 権限判定の純粋ロジック（DB の is_business_owner / has_business_access と同じ規則）。
// owner: 事業所設定・定期報告の提出済み化・メンバー管理。staff: 台帳の閲覧・作成・編集、立入出力、監査ログ閲覧。

export const ROLES = ["owner", "staff"] as const;
export type Role = (typeof ROLES)[number];
export const ROLE_LABEL: Record<Role, string> = { owner: "責任者", staff: "スタッフ" };

export type Action = "ledger:write" | "business:update" | "report:submit" | "members:manage";

const OWNER_ONLY: readonly Action[] = ["business:update", "report:submit", "members:manage"];

export function isRole(v: unknown): v is Role {
  return typeof v === "string" && (ROLES as readonly string[]).includes(v);
}

/** 事業所の登録 owner（businesses.owner_id）または members.role = 'owner' のとき owner */
export function resolveRole(args: { userId: string; ownerId: string; memberRole?: string | null }): Role | null {
  if (args.userId === args.ownerId) return "owner";
  return isRole(args.memberRole) ? args.memberRole : null;
}

export function can(role: Role | null, action: Action): boolean {
  if (!role) return false;
  return OWNER_ONLY.includes(action) ? role === "owner" : true;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export function normalizeEmail(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const s = v.normalize("NFKC").trim().toLowerCase();
  return s.length <= 254 && EMAIL_RE.test(s) ? s : null;
}

/** 招待リンクのトークン（uuid）かどうか */
export function isUuid(v: unknown): v is string {
  return typeof v === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
}
