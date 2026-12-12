"use server";

import { redirect } from "next/navigation";
import { blockWritesInMaintenance } from "@/lib/maintenance";
import { requireOwner } from "@/lib/ledger/context";
import { loadReportSummary, parseYear } from "@/lib/ledger/queries";
import { ApprovalRequiredError, finalizeSubmission, grantApproval, requestSubmission } from "@/lib/agents/report";
import { todayJst } from "@/lib/dates";
import { nextReportDeadline } from "@/lib/agents/report";

/**
 * 「提出済みにする」確定アクション。承認ゲート:
 * 確認画面のチェック（acknowledged）と、画面に表示した集計の digest が揃って初めて Approval が発行され、
 * finalizeSubmission 以外に submitted へ進める経路は無い。
 */
export async function submitReport(fd: FormData) {
  blockWritesInMaintenance("/reports");
  const ctx = await requireOwner("report:submit", "/reports");
  const year = parseYear(String(fd.get("year") ?? ""), nextReportDeadline(todayJst()).fiscalYear);
  const summary = await loadReportSummary(ctx, year);
  try {
    const approval = grantApproval(requestSubmission(summary), {
      acknowledged: fd.get("acknowledged") === "on",
      acknowledgedDrafts: fd.get("acknowledged_drafts") === "on",
      shownDigest: String(fd.get("digest") ?? ""),
      approvedBy: ctx.user.id,
    });
    await finalizeSubmission({ store: { submitConfirmed: (i) => ctx.db.submitReport(i) }, audit: ctx.audit }, { businessId: ctx.business.id, summary, approval });
  } catch (e) {
    if (e instanceof ApprovalRequiredError) {
      redirect(`/reports/confirm?year=${year}&error=${encodeURIComponent(e.message)}`);
    }
    redirect(`/reports/confirm?year=${year}&error=${encodeURIComponent(e instanceof Error ? e.message : "「提出済み」にできませんでした")}`);
  }
  redirect(`/reports?year=${year}&submitted=1`);
}
