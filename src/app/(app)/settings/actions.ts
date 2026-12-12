"use server";

import { redirect } from "next/navigation";
import { blockWritesInMaintenance } from "@/lib/maintenance";
import { requireUser } from "@/lib/ledger/context";
import { can } from "@/lib/permissions";
import { intakeBusiness } from "@/lib/agents/intake";
import { validateBusiness } from "@/lib/agents/validation";
import { AuditAgent } from "@/lib/agents/audit";

export async function saveBusiness(fd: FormData) {
  blockWritesInMaintenance("/settings");
  const { account, user, business, role, db } = await requireUser();
  // 既存事業所の設定変更は owner のみ（RLS でも拒否される）。事業所が無い場合の新規作成は誰でも可
  if (business && !can(role, "business:update")) redirect("/settings?error=" + encodeURIComponent("事業所設定を変更できるのは責任者（owner）だけです"));
  const draft = intakeBusiness(Object.fromEntries(fd), fd.getAll("business_types"));
  const result = validateBusiness(draft);
  if (!result.ok) {
    const msg = result.issues.filter((i) => i.severity === "error").map((i) => i.message).join(" / ");
    redirect("/settings?error=" + encodeURIComponent(msg));
  }
  let id = business?.id;
  let failure: string | null = null;
  try {
    if (id && db) await db.updateBusiness(draft.data);
    else id = await account.createBusiness(draft.data);
  } catch (e) {
    failure = e instanceof Error ? e.message : String(e);
  }
  if (failure !== null || !id) redirect("/settings?error=" + encodeURIComponent("保存に失敗しました: " + (failure ?? "")));
  await new AuditAgent(account.scope(id).audit).record({
    businessId: id!,
    actorId: user.id,
    action: business ? "update" : "create",
    entityType: "business",
    entityId: id!,
    payload: { ...draft.data },
  });
  redirect(business ? "/settings?saved=1" : "/settings?saved=1&new=1");
}
