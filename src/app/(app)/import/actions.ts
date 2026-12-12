"use server";

import { requireLedger } from "@/lib/ledger/context";
import { saveLedgerRecord } from "@/lib/ledger/write";
import { todayJst } from "@/lib/dates";
import { READONLY_MESSAGE } from "@/lib/billing/access";
import { MAINTENANCE_MESSAGE, isMaintenanceReadOnly } from "@/lib/maintenance";
import {
  IMPORT_SPECS, MAX_IMPORT_BYTES, isBlankRow, isImportKind, parseImportCsv, prepareImportRow,
} from "@/lib/import";
import type { Issue } from "@/lib/types";

export interface ImportRowResult {
  line: number;
  label: string;
  outcome: "ready" | "saved" | "error";
  /** 取り込み時: 保存できたが確定に必要な不備が残る行の指摘（下書きとして保存） */
  issues: Issue[];
  error?: string;
}

export interface ImportState {
  stage: "idle" | "preview" | "done" | "error";
  kind?: string;
  csv?: string;
  message?: string;
  ignoredColumns?: string[];
  rows?: ImportRowResult[];
}

const rowLabel = (kind: string, raw: Record<string, string>) =>
  (kind === "animals" ? raw.name : raw.animal_name || raw.counterparty_name) || "（名前なし）";

/** mode=preview: 検証のみ（保存しない） / mode=import: 下書きとして保存（監査ログ付き）。どちらも CSV をサーバ側で再解析する */
export async function importAction(_prev: ImportState, fd: FormData): Promise<ImportState> {
  const ctx = await requireLedger(); // staff も可（台帳の作成権限）
  const kind = fd.get("kind");
  if (!isImportKind(kind)) return { stage: "error", message: "取り込む台帳を選んでください" };
  const mode = fd.get("mode") === "import" ? "import" : "preview";
  if (mode === "import" && isMaintenanceReadOnly()) return { stage: "error", kind, message: MAINTENANCE_MESSAGE };
  if (mode === "import" && ctx.access.level === "readonly") return { stage: "error", kind, message: READONLY_MESSAGE };

  let csv = typeof fd.get("csv") === "string" ? (fd.get("csv") as string) : "";
  const file = fd.get("file");
  if (file instanceof File && file.size > 0) {
    if (file.size > MAX_IMPORT_BYTES) return { stage: "error", kind, message: "ファイルが大きすぎます（上限 1MB）" };
    csv = await file.text();
  }
  if (csv.length > MAX_IMPORT_BYTES) return { stage: "error", kind, message: "ファイルが大きすぎます（上限 1MB）" };
  if (!csv.trim()) return { stage: "error", kind, message: "CSV ファイルを選択してください" };

  const parsed = parseImportCsv(kind, csv);
  if (!parsed.ok) return { stage: "error", kind, message: parsed.error };

  const spec = IMPORT_SPECS[kind];
  const today = todayJst();
  const rows: ImportRowResult[] = [];
  for (const { line, raw } of parsed.rows) {
    const label = rowLabel(kind, raw);
    if (isBlankRow(raw)) {
      rows.push({ line, label, outcome: "error", issues: [], error: "空の行のため読み飛ばしました" });
      continue;
    }
    try {
      const p = prepareImportRow(kind, raw, today);
      if (mode === "preview") {
        rows.push({ line, label, outcome: "ready", issues: p.result.issues });
        continue;
      }
      // 1行の失敗で全体を止めない: 行ごとに try/catch
      await saveLedgerRecord(ctx, {
        table: spec.table, entityType: spec.entityType, draft: p.draft, result: p.result,
        withRetention: kind === "care-records",
      });
      rows.push({ line, label, outcome: "saved", issues: p.result.issues });
    } catch (e) {
      rows.push({ line, label, outcome: "error", issues: [], error: e instanceof Error ? e.message : "保存に失敗しました" });
    }
  }
  return {
    stage: mode === "preview" ? "preview" : "done",
    kind,
    csv: mode === "preview" ? csv : undefined,
    ignoredColumns: parsed.ignoredColumns,
    rows,
  };
}
