"use server";

import { redirect } from "next/navigation";
import { requireLedger } from "@/lib/ledger/context";
import { intakeBreeding } from "@/lib/agents/intake";
import { validateBreeding } from "@/lib/agents/validation";
import { evaluateBreeding } from "@/lib/agents/breeding-guard";
import { saveOrRedirect, savedQuery } from "@/lib/ledger/write";
import { todayJst } from "@/lib/dates";
import type { AnimalRow, BreedingRow, Issue } from "@/lib/types";

export async function saveBreeding(fd: FormData) {
  const ctx = await requireLedger();
  const draft = intakeBreeding(Object.fromEntries(fd));
  const result = validateBreeding(draft, todayJst());

  // BreedingGuard: 警告のみ（保存は妨げない）。母個体は自事業所の個体台帳から引く
  let extraIssues: Issue[] = [];
  if (draft.data.mother_id) {
    const { data: mother } = await ctx.supabase.from("animals").select("*").eq("id", draft.data.mother_id).eq("business_id", ctx.business.id).maybeSingle();
    if (!mother) {
      draft.data.mother_id = null; // 他事業所・存在しない個体は受け付けない（検証で下書きになる）
      result.issues.push({ field: "mother_id", severity: "error", message: "選んだ母個体が個体台帳に見つかりませんでした" });
      result.status = "draft";
      result.ok = false;
    } else {
      const { data: history } = await ctx.supabase.from("breeding_records").select("*").eq("business_id", ctx.business.id).eq("mother_id", draft.data.mother_id);
      extraIssues = evaluateBreeding(mother as AnimalRow, (history ?? []) as BreedingRow[], { ...draft.data })
        .filter((w) => w.level !== "info")
        .map((w) => ({ field: "mother_id", message: w.message, severity: w.level === "error" ? "error" : "warning" }));
    }
  }
  const out = await saveOrRedirect(ctx, "/breeding", { table: "breeding_records", entityType: "breeding_record", draft, result, extraIssues, withRetention: true });
  redirect(`/breeding${savedQuery(out)}`);
}
