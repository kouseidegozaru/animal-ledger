"use server";

import { redirect } from "next/navigation";
import { blockWritesInMaintenance } from "@/lib/maintenance";
import { getAccountDb } from "@/lib/auth/server";
import { isUuid } from "@/lib/permissions";
import { AuditAgent } from "@/lib/agents/audit";

export async function acceptInvite(fd: FormData) {
  const token = fd.get("token");
  if (!isUuid(token)) redirect("/dashboard");
  blockWritesInMaintenance(`/invite/${token}`);
  const account = await getAccountDb();
  if (!account) redirect(`/login?next=${encodeURIComponent(`/invite/${token}`)}`);
  const r = await account.acceptInvite(token);
  if ("error" in r) redirect(`/invite/${token}?error=${encodeURIComponent(r.error)}`);
  // 参加の監査記録（参加者本人が actor）
  await new AuditAgent(account.scope(r.businessId).audit).record({
    businessId: r.businessId, actorId: account.user.id, action: "create",
    entityType: "business_member", entityId: account.user.id, payload: { via: "invite" },
  });
  redirect("/dashboard");
}
