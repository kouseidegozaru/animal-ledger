"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { isUuid } from "@/lib/permissions";
import { AuditAgent } from "@/lib/agents/audit";
import { supabaseAuditStore } from "@/lib/ledger/stores";

export async function acceptInvite(fd: FormData) {
  const token = fd.get("token");
  if (!isUuid(token)) redirect("/dashboard");
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) redirect(`/login?next=${encodeURIComponent(`/invite/${token}`)}`);
  const { data, error } = await supabase.rpc("accept_business_invite", { p_token: token });
  if (error || !data) {
    redirect(`/invite/${token}?error=${encodeURIComponent(error?.message ?? "参加できませんでした。時間をおいてもう一度お試しください")}`);
  }
  // 参加の監査記録（参加者本人が actor）
  await new AuditAgent(supabaseAuditStore(supabase)).record({
    businessId: data as string, actorId: auth.user.id, action: "create",
    entityType: "business_member", entityId: auth.user.id, payload: { via: "invite" },
  });
  redirect("/dashboard");
}
