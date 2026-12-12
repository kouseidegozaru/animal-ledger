import { cache } from "react";
import { redirect } from "next/navigation";
import { getAccountDb } from "../auth/server";
import { AuditAgent } from "../agents/audit";
import type { BusinessRow } from "../types";
import { can, type Action, type Role } from "../permissions";
import { accessLevel, type AccessResult } from "../billing/access";
import type { SubscriptionRow } from "../billing/queries";
import type { AccountDb, AppUser, ScopedDb } from "../db/types";

export interface LedgerContext {
  /** 選択中の事業所に限定したデータアクセス（他の事業所の行は返さない） */
  db: ScopedDb;
  account: AccountDb;
  user: AppUser;
  business: BusinessRow;
  role: Role;
  audit: AuditAgent;
  /** 課金状態による利用可否（readonly なら台帳への書き込み不可） */
  access: AccessResult;
  subscription: SubscriptionRow | null;
}

const getBase = cache(async () => {
  const account = await getAccountDb();
  if (!account) redirect("/login");
  // アクセスできる事業所のうち、自分が登録 owner の事業所を優先し、無ければ参加先の事業所
  const { business, role } = await account.resolveBusiness();
  return { account, user: account.user, business, role, db: business ? account.scope(business.id) : null };
});

/** ログイン必須（事業所は未作成でも可。/settings 用） */
export async function requireUser() {
  return getBase();
}

/** ログイン + 事業所必須。事業所が無ければ設定画面へ誘導 */
export async function requireLedger(): Promise<LedgerContext> {
  const { account, user, business, role, db } = await getBase();
  if (!business || !role || !db) redirect("/settings?setup=1");
  const subscription = await db.loadSubscription();
  const access = accessLevel({
    businessCreatedAt: business.created_at,
    subscription: subscription ? { status: subscription.status, currentPeriodEnd: subscription.current_period_end } : null,
    now: new Date(),
  });
  return { db, account, user, business, role, audit: new AuditAgent(db.audit), access, subscription };
}

/** owner（責任者）必須。staff は指定のパスへ戻す（サーバ側の権限チェック） */
export async function requireOwner(action: Action, backTo: string): Promise<LedgerContext> {
  const ctx = await requireLedger();
  if (!can(ctx.role, action)) redirect(`${backTo}${backTo.includes("?") ? "&" : "?"}error=${encodeURIComponent("この操作は責任者（owner）だけが行えます")}`);
  return ctx;
}
