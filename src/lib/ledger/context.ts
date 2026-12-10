import { cache } from "react";
import { redirect } from "next/navigation";
import type { SupabaseClient, User } from "@supabase/supabase-js";
import { createClient } from "../supabase/server";
import { AuditAgent } from "../agents/audit";
import { supabaseAuditStore } from "./stores";
import type { BusinessRow } from "../types";
import { can, resolveRole, type Action, type Role } from "../permissions";
import { accessLevel, type AccessResult } from "../billing/access";
import { loadSubscription, type SubscriptionRow } from "../billing/queries";

export interface LedgerContext {
  supabase: SupabaseClient;
  user: User;
  business: BusinessRow;
  role: Role;
  audit: AuditAgent;
  /** 課金状態による利用可否（readonly なら台帳への書き込み不可） */
  access: AccessResult;
  subscription: SubscriptionRow | null;
}

const getBase = cache(async () => {
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) redirect("/login");
  // RLS によりアクセスできる事業所のみ返る。自分が登録 owner の事業所を優先し、無ければ参加先の事業所
  const { data: list } = await supabase.from("businesses").select("*").order("created_at");
  const rows = (list as BusinessRow[] | null) ?? [];
  const business = rows.find((b) => b.owner_id === data.user.id) ?? rows[0] ?? null;
  let role: Role | null = null;
  if (business) {
    const { data: m } = await supabase
      .from("business_members")
      .select("role")
      .eq("business_id", business.id)
      .eq("user_id", data.user.id)
      .maybeSingle();
    role = resolveRole({ userId: data.user.id, ownerId: business.owner_id, memberRole: m?.role });
  }
  return { supabase, user: data.user, business, role };
});

/** ログイン必須（事業所は未作成でも可。/settings 用） */
export async function requireUser() {
  return getBase();
}

/** ログイン + 事業所必須。事業所が無ければ設定画面へ誘導 */
export async function requireLedger(): Promise<LedgerContext> {
  const { supabase, user, business, role } = await getBase();
  if (!business || !role) redirect("/settings?setup=1");
  const subscription = await loadSubscription(supabase, business.id);
  const access = accessLevel({
    businessCreatedAt: business.created_at,
    subscription: subscription ? { status: subscription.status, currentPeriodEnd: subscription.current_period_end } : null,
    now: new Date(),
  });
  return { supabase, user, business, role, audit: new AuditAgent(supabaseAuditStore(supabase)), access, subscription };
}

/** owner（責任者）必須。staff は指定のパスへ戻す（サーバ側の権限チェック） */
export async function requireOwner(action: Action, backTo: string): Promise<LedgerContext> {
  const ctx = await requireLedger();
  if (!can(ctx.role, action)) redirect(`${backTo}${backTo.includes("?") ? "&" : "?"}error=${encodeURIComponent("この操作は責任者（owner）だけが行えます")}`);
  return ctx;
}
