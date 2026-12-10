"use server";

import { redirect } from "next/navigation";
import { requireUser } from "@/lib/ledger/context";
import { can } from "@/lib/permissions";
import { intakeBusiness } from "@/lib/agents/intake";
import { validateBusiness } from "@/lib/agents/validation";
import { AuditAgent } from "@/lib/agents/audit";
import { supabaseAuditStore } from "@/lib/ledger/stores";

export async function saveBusiness(fd: FormData) {
  const { supabase, user, business, role } = await requireUser();
  // 既存事業所の設定変更は owner のみ（RLS でも拒否される）。事業所が無い場合の新規作成は誰でも可
  if (business && !can(role, "business:update")) redirect("/settings?error=" + encodeURIComponent("事業所設定を変更できるのは責任者（owner）だけです"));
  const draft = intakeBusiness(Object.fromEntries(fd), fd.getAll("business_types"));
  const result = validateBusiness(draft);
  if (!result.ok) {
    const msg = result.issues.filter((i) => i.severity === "error").map((i) => i.message).join(" / ");
    redirect("/settings?error=" + encodeURIComponent(msg));
  }
  let id = business?.id;
  if (id) {
    const { error } = await supabase.from("businesses").update(draft.data).eq("id", id);
    if (error) redirect("/settings?error=" + encodeURIComponent("保存に失敗しました: " + error.message));
  } else {
    const { data, error } = await supabase.from("businesses").insert({ ...draft.data, owner_id: user.id }).select("id").single();
    if (error || !data) redirect("/settings?error=" + encodeURIComponent("保存に失敗しました: " + (error?.message ?? "")));
    id = data.id as string;
  }
  await new AuditAgent(supabaseAuditStore(supabase)).record({
    businessId: id!,
    actorId: user.id,
    action: business ? "update" : "create",
    entityType: "business",
    entityId: id!,
    payload: { ...draft.data },
  });
  redirect(business ? "/settings?saved=1" : "/settings?saved=1&new=1");
}
