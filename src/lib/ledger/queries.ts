import type { LedgerContext } from "./context";
import type { AnimalRow, CareRecordRow, ReportSubmissionRow } from "../types";
import { fiscalYearRange, summarizeReport } from "../agents/report";
import type { ReportSummary } from "../agents/report";

export async function loadReportSummary(ctx: LedgerContext, fiscalYear: number): Promise<ReportSummary> {
  const { from, to } = fiscalYearRange(fiscalYear);
  const inYear = (status: string) => [
    { col: "status", op: "eq" as const, value: status },
    { col: "record_date", op: "gte" as const, value: from },
    { col: "record_date", op: "lte" as const, value: to },
  ];
  const [care, animals, drafts] = await Promise.all([
    ctx.db.list<CareRecordRow>("care_records", { where: inYear("confirmed") }),
    ctx.db.list<Pick<AnimalRow, "id" | "species" | "acquired_on" | "status">>("animals", { columns: ["id", "species", "acquired_on", "status"] }),
    ctx.db.list<CareRecordRow>("care_records", { where: inYear("draft") }),
  ]);
  // 日付が未入力の下書きは年度を特定できないため集計対象外（下書き一覧で確認する）
  return summarizeReport(fiscalYear, [...care, ...drafts], animals);
}

export async function loadSubmission(ctx: LedgerContext, fiscalYear: number): Promise<ReportSubmissionRow | null> {
  return ctx.db.getSubmission(fiscalYear);
}

export function parseYear(v: string | undefined, fallback: number): number {
  const n = Number(v);
  return Number.isInteger(n) && n >= 2000 && n <= 2100 ? n : fallback;
}
