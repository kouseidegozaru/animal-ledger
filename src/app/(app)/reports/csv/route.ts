import { requireLedger } from "@/lib/ledger/context";
import { loadReportSummary, parseYear } from "@/lib/ledger/queries";
import { nextReportDeadline, summaryToCsv } from "@/lib/agents/report";
import { csvResponse } from "@/lib/csv";
import { todayJst } from "@/lib/dates";

export async function GET(request: Request) {
  const ctx = await requireLedger();
  const year = parseYear(new URL(request.url).searchParams.get("year") ?? undefined, nextReportDeadline(todayJst()).fiscalYear);
  const summary = await loadReportSummary(ctx, year);
  return csvResponse(`teiki-hokoku-${year}.csv`, summaryToCsv(summary));
}
