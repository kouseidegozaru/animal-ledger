import type { LedgerContext } from "./context";
import type { AnimalRow, CareRecordRow, ReportSubmissionRow } from "../types";
import { fiscalYearRange, summarizeReport } from "../agents/report";
import type { ReportSummary } from "../agents/report";

export async function loadReportSummary(ctx: LedgerContext, fiscalYear: number): Promise<ReportSummary> {
  const { from, to } = fiscalYearRange(fiscalYear);
  const [{ data: care }, { data: animals }, { data: drafts }] = await Promise.all([
    ctx.supabase.from("care_records").select("*").eq("business_id", ctx.business.id).eq("status", "confirmed").gte("record_date", from).lte("record_date", to),
    ctx.supabase.from("animals").select("id,species,acquired_on,status").eq("business_id", ctx.business.id),
    ctx.supabase.from("care_records").select("*").eq("business_id", ctx.business.id).eq("status", "draft").gte("record_date", from).lte("record_date", to),
  ]);
  // 日付が未入力の下書きは年度を特定できないため集計対象外（下書き一覧で確認する）
  return summarizeReport(fiscalYear, [...((care ?? []) as CareRecordRow[]), ...((drafts ?? []) as CareRecordRow[])], (animals ?? []) as Pick<AnimalRow, "id" | "species" | "acquired_on" | "status">[]);
}

export async function loadSubmission(ctx: LedgerContext, fiscalYear: number): Promise<ReportSubmissionRow | null> {
  const { data } = await ctx.supabase.from("report_submissions").select("*").eq("business_id", ctx.business.id).eq("fiscal_year", fiscalYear).maybeSingle();
  return (data as ReportSubmissionRow | null) ?? null;
}

export function parseYear(v: string | undefined, fallback: number): number {
  const n = Number(v);
  return Number.isInteger(n) && n >= 2000 && n <= 2100 ? n : fallback;
}
