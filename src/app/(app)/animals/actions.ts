"use server";

import { redirect } from "next/navigation";
import { blockWritesInMaintenance } from "@/lib/maintenance";
import { requireLedger } from "@/lib/ledger/context";
import { intakeAnimal } from "@/lib/agents/intake";
import { validateAnimal } from "@/lib/agents/validation";
import { saveOrRedirect, savedQuery } from "@/lib/ledger/write";
import { todayJst } from "@/lib/dates";

export async function saveAnimal(fd: FormData) {
  blockWritesInMaintenance("/animals");
  const ctx = await requireLedger();
  const id = typeof fd.get("id") === "string" && fd.get("id") ? (fd.get("id") as string) : null;
  const draft = intakeAnimal(Object.fromEntries(fd));
  const result = validateAnimal(draft, todayJst());
  const out = await saveOrRedirect(ctx, "/animals", { table: "animals", entityType: "animal", id, draft, result });
  redirect(`/animals${savedQuery(out)}`);
}
