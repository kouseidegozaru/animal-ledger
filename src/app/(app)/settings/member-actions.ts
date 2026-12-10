"use server";

import { redirect } from "next/navigation";
import { requireOwner } from "@/lib/ledger/context";
import { isRole, isUuid, normalizeEmail } from "@/lib/permissions";

const back = (q: string) => `/settings?${q}`;
const err = (m: string) => back("error=" + encodeURIComponent(m));

// 監査ログは追記専用で消せないため、payload にメールアドレスは入れない（招待 ID・role のみ）

export async function inviteMember(fd: FormData) {
  const ctx = await requireOwner("members:manage", "/settings");
  const email = normalizeEmail(fd.get("email"));
  const role = fd.get("role");
  if (!email) redirect(err("メールアドレスの形式が正しくありません"));
  if (!isRole(role)) redirect(err("権限の指定が正しくありません"));
  const { data, error } = await ctx.supabase
    .from("business_invites")
    .insert({ business_id: ctx.business.id, email, role, created_by: ctx.user.id })
    .select("id")
    .single();
  if (error || !data) redirect(err("招待を作成できませんでした: " + (error?.message ?? "")));
  await ctx.audit.record({
    businessId: ctx.business.id, actorId: ctx.user.id, action: "create",
    entityType: "business_invite", entityId: data.id as string, payload: { role },
  });
  redirect(back("invited=1"));
}

export async function revokeInvite(fd: FormData) {
  const ctx = await requireOwner("members:manage", "/settings");
  const id = fd.get("id");
  if (!isUuid(id)) redirect(err("対象の招待が見つかりませんでした"));
  const { error } = await ctx.supabase
    .from("business_invites")
    .update({ status: "revoked" })
    .eq("id", id).eq("business_id", ctx.business.id).eq("status", "pending");
  if (error) redirect(err("招待を取り消せませんでした: " + error.message));
  await ctx.audit.record({
    businessId: ctx.business.id, actorId: ctx.user.id, action: "update",
    entityType: "business_invite", entityId: id, payload: { status: "revoked" },
  });
  redirect(back("revoked=1"));
}

export async function removeMember(fd: FormData) {
  const ctx = await requireOwner("members:manage", "/settings");
  const id = fd.get("id");
  if (!isUuid(id)) redirect(err("対象のメンバーが見つかりませんでした"));
  const { data: m } = await ctx.supabase
    .from("business_members").select("user_id,role").eq("id", id).eq("business_id", ctx.business.id).maybeSingle();
  if (!m) redirect(err("メンバーが見つかりません"));
  if (m.user_id === ctx.business.owner_id) redirect(err("事業所の登録者（責任者）は削除できません"));
  if (m.user_id === ctx.user.id) redirect(err("自分自身は削除できません"));
  const { error } = await ctx.supabase.from("business_members").delete().eq("id", id).eq("business_id", ctx.business.id);
  if (error) redirect(err("メンバーを削除できませんでした: " + error.message));
  await ctx.audit.record({
    businessId: ctx.business.id, actorId: ctx.user.id, action: "delete",
    entityType: "business_member", entityId: id, payload: { role: m.role },
  });
  redirect(back("removed=1"));
}
