import { requireLedger } from "@/lib/ledger/context";
import { LEDGER_KEYS, buildTables, combinedCsv, loadInspectionData, parsePeriod, singleCsv } from "@/lib/ledger/inspection";
import type { LedgerKey } from "@/lib/ledger/inspection";
import { csvResponse } from "@/lib/csv";
import { todayJst } from "@/lib/dates";

export async function GET(request: Request) {
  const ctx = await requireLedger();
  const sp = new URL(request.url).searchParams;
  const { from, to } = parsePeriod(sp.get("from"), sp.get("to"), todayJst());
  const data = await loadInspectionData(ctx, from, to);
  const tables = buildTables(data);
  const ledger = sp.get("ledger");
  const one = LEDGER_KEYS.includes(ledger as LedgerKey) ? tables.find((t) => t.key === ledger) : undefined;
  if (one) return csvResponse(`inspection-${one.key}-${from}_${to}.csv`, singleCsv(one));
  return csvResponse(`inspection-all-${from}_${to}.csv`, combinedCsv(data, tables));
}
