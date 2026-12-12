// 台帳レコードの書き込みパイプライン: Intake(下書き) → Validation(確定可否) → 保存 → Audit(追記)
import type { Draft } from "../agents/intake";
import type { ValidationResult } from "../agents/validation";
import type { Issue } from "../types";
import { redirect } from "next/navigation";
import type { LedgerContext } from "./context";
import { ReadOnlyError } from "../billing/access";
import { MaintenanceReadOnlyError, assertWritable } from "../maintenance";

export type { LedgerTable } from "../db/types";
import type { LedgerTable } from "../db/types";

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
  // メンテナンス（読み取り専用モード）: 全事業所で書き込み不可
  assertWritable();
  // 課金ゲート: 無料期間が終了し有効なサブスクが無い事業所は書き込み不可（閲覧・出力は可）
  if (ctx.access.level === "readonly") throw new ReadOnlyError();
  const { db, user, business, audit } = ctx;
  const { table, draft, result } = args;
  const issues = [...result.issues, ...(args.extraIssues ?? [])];
  const row: Record<string, unknown> = { ...draft.data, status: result.status, issues };
  if (args.withRetention) row.retain_until = result.retainUntil;

  let id = args.id ?? null;
  let previousStatus: string | null = null;
  if (id) {
    const before = await db.get<{ status: string }>(table, id);
    if (!before) throw new Error("対象の記録が見つかりません");
    previousStatus = before.status;
    await db.updateRecord(table, id, row);
  } else {
    id = await db.insertRecord(table, row);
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

/** Server Action 用: 閲覧のみの事業所・メンテナンス中なら、一覧画面へエラー付きで戻す（それ以外の例外はそのまま投げる） */
export async function saveOrRedirect<T extends object>(
  ctx: LedgerContext,
  backPath: string,
  args: Parameters<typeof saveLedgerRecord<T>>[1],
): Promise<SaveOutcome> {
  try {
    return await saveLedgerRecord(ctx, args);
  } catch (e) {
    if (e instanceof ReadOnlyError || e instanceof MaintenanceReadOnlyError) redirect(`${backPath}?error=${encodeURIComponent(e.message)}`);
    throw e;
  }
}
