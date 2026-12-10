// 台帳レコードの書き込みパイプライン: Intake(下書き) → Validation(確定可否) → 保存 → Audit(追記)
import type { Draft } from "../agents/intake";
import type { ValidationResult } from "../agents/validation";
import type { Issue } from "../types";
import type { LedgerContext } from "./context";

export type LedgerTable = "animals" | "care_records" | "daily_logs" | "breeding_records";

export interface SaveOutcome {
  id: string;
  status: "draft" | "confirmed";
  issues: Issue[];
}

export async function saveLedgerRecord<T extends object>(
  ctx: LedgerContext,
  args: {
    table: LedgerTable;
    entityType: string;
    id?: string | null;
    draft: Draft<T>;
    result: ValidationResult;
    /** 検証以外の警告（BreedingGuard など）。確定可否には影響しない */
    extraIssues?: Issue[];
    withRetention?: boolean;
  },
): Promise<SaveOutcome> {
  const { supabase, user, business, audit } = ctx;
  const { table, draft, result } = args;
  const issues = [...result.issues, ...(args.extraIssues ?? [])];
  const row: Record<string, unknown> = { ...draft.data, status: result.status, issues };
  if (args.withRetention) row.retain_until = result.retainUntil;

  let id = args.id ?? null;
  let previousStatus: string | null = null;
  if (id) {
    const { data: before } = await supabase.from(table).select("status").eq("id", id).eq("business_id", business.id).maybeSingle();
    if (!before) throw new Error("対象の記録が見つかりません");
    previousStatus = before.status;
    const { error } = await supabase.from(table).update(row).eq("id", id).eq("business_id", business.id);
    if (error) throw new Error(`保存に失敗しました: ${error.message}`);
  } else {
    const { data, error } = await supabase
      .from(table)
      .insert({ ...row, business_id: business.id })
      .select("id")
      .single();
    if (error || !data) throw new Error(`保存に失敗しました: ${error?.message ?? "不明なエラー"}`);
    id = data.id as string;
  }

  const base = { businessId: business.id, actorId: user.id, entityType: args.entityType, entityId: id };
  const payload = { status: result.status, data: draft.data, issueCount: issues.length };
  await audit.record({ ...base, action: args.id ? "update" : "create", payload });
  if (result.status === "confirmed" && previousStatus !== "confirmed") {
    // 下書き → 確定 への昇格（新規で最初から確定の場合も「確定」を記録する）
    await audit.record({ ...base, action: "confirm", payload: { status: "confirmed" } });
  }
  return { id, status: result.status, issues };
}

export function savedQuery(o: SaveOutcome): string {
  return `?saved=${o.status}${o.issues.some((i) => i.severity === "error") ? "&errors=1" : ""}`;
}
