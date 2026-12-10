"use server";

import { redirect } from "next/navigation";
import { requireUser } from "@/lib/ledger/context";
import { intakeBusiness } from "@/lib/agents/intake";
import { validateBusiness } from "@/lib/agents/validation";
import { AuditAgent } from "@/lib/agents/audit";
import { supabaseAuditStore } from "@/lib/ledger/stores";

export async function saveBusiness(fd: FormData) {
  const { supabase, user, business } = await requireUser();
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
  redirect("/settings?saved=1");
}
