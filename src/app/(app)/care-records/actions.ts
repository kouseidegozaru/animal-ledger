"use server";

import { redirect } from "next/navigation";
import { blockWritesInMaintenance } from "@/lib/maintenance";
import { requireLedger } from "@/lib/ledger/context";
import { intakeCareRecord } from "@/lib/agents/intake";
import { validateCareRecord } from "@/lib/agents/validation";
import { saveOrRedirect, savedQuery } from "@/lib/ledger/write";
import { todayJst } from "@/lib/dates";
import type { AnimalRow } from "@/lib/types";

export async function saveCareRecord(fd: FormData) {
  blockWritesInMaintenance("/care-records");
  const ctx = await requireLedger();
  const id = typeof fd.get("id") === "string" && fd.get("id") ? (fd.get("id") as string) : null;
  const draft = intakeCareRecord(Object.fromEntries(fd));
  // 個体台帳から選んだ場合は、その個体を正とする（名前・種は個体から導く）
  if (draft.data.animal_id) {
    const a = await ctx.db.get<AnimalRow>("animals", draft.data.animal_id);
    if (!a) {
      draft.data.animal_id = null; // 他事業所・存在しない ID は無視（検証で不備になる）
    } else {
      draft.data.animal_name = null;
      draft.data.animal_species = null;
    }
  }
  const result = validateCareRecord(draft, todayJst());
  const out = await saveOrRedirect(ctx, "/care-records", { table: "care_records", entityType: "care_record", id, draft, result, withRetention: true });
  redirect(`/care-records${savedQuery(out)}`);
}
