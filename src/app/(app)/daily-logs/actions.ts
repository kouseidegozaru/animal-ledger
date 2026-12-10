"use server";

import { redirect } from "next/navigation";
import { requireLedger } from "@/lib/ledger/context";
import { intakeDailyLog } from "@/lib/agents/intake";
import { validateDailyLog } from "@/lib/agents/validation";
import { saveLedgerRecord, savedQuery } from "@/lib/ledger/write";
import { todayJst } from "@/lib/dates";

export async function saveDailyLog(fd: FormData) {
  const ctx = await requireLedger();
  const draft = intakeDailyLog(Object.fromEntries(fd));
  const result = validateDailyLog(draft, todayJst());
  const out = await saveLedgerRecord(ctx, { table: "daily_logs", entityType: "daily_log", draft, result, withRetention: true });
  redirect(`/daily-logs${savedQuery(out)}`);
}
