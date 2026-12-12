"use server";

import { redirect } from "next/navigation";
import { blockWritesInMaintenance } from "@/lib/maintenance";
import { requireOwner } from "@/lib/ledger/context";
import { isRole, isUuid, normalizeEmail } from "@/lib/permissions";

const back = (q: string) => `/settings?${q}`;
const err = (m: string) => back("error=" + encodeURIComponent(m));

// 監査ログは追記専用で消せないため、payload にメールアドレスは入れない（招待 ID・role のみ）

export async function inviteMember(fd: FormData) {
  blockWritesInMaintenance("/settings");
  const ctx = await requireOwner("members:manage", "/settings");
  const email = normalizeEmail(fd.get("email"));
  const role = fd.get("role");
  if (!email) redirect(err("メールアドレスの形式が正しくありません"));
  if (!isRole(role)) redirect(err("権限の指定が正しくありません"));
  let inviteId: string | null = null;
  let failure = "";
  try {
    inviteId = await ctx.db.createInvite({ email, role });
  } catch (e) {
    failure = e instanceof Error ? e.message : String(e);
  }
  if (!inviteId) redirect(err("招待を作成できませんでした: " + failure));
  await ctx.audit.record({
    businessId: ctx.business.id, actorId: ctx.user.id, action: "create",
    entityType: "business_invite", entityId: inviteId, payload: { role },
  });
  redirect(back("invited=1"));
}

export async function revokeInvite(fd: FormData) {
  blockWritesInMaintenance("/settings");
  const ctx = await requireOwner("members:manage", "/settings");
  const id = fd.get("id");
  if (!isUuid(id)) redirect(err("対象の招待が見つかりませんでした"));
  const revokeError = await ctx.db.revokeInvite(id).then(() => null, (e: unknown) => (e instanceof Error ? e.message : String(e)));
  if (revokeError !== null) redirect(err("招待を取り消せませんでした: " + revokeError));
  await ctx.audit.record({
    businessId: ctx.business.id, actorId: ctx.user.id, action: "update",
    entityType: "business_invite", entityId: id, payload: { status: "revoked" },
  });
  redirect(back("revoked=1"));
}

export async function removeMember(fd: FormData) {
  blockWritesInMaintenance("/settings");
  const ctx = await requireOwner("members:manage", "/settings");
  const id = fd.get("id");
  if (!isUuid(id)) redirect(err("対象のメンバーが見つかりませんでした"));
  const m = await ctx.db.getMember(id);
  if (!m) redirect(err("メンバーが見つかりません"));
  if (m.user_id === ctx.business.owner_id) redirect(err("事業所の登録者（責任者）は削除できません"));
  if (m.user_id === ctx.user.id) redirect(err("自分自身は削除できません"));
  const deleteError = await ctx.db.deleteMember(id).then(() => null, (e: unknown) => (e instanceof Error ? e.message : String(e)));
  if (deleteError !== null) redirect(err("メンバーを削除できませんでした: " + deleteError));
  await ctx.audit.record({
    businessId: ctx.business.id, actorId: ctx.user.id, action: "delete",
    entityType: "business_member", entityId: id, payload: { role: m.role },
  });
  redirect(back("removed=1"));
}
