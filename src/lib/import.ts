// CSV インポートの列定義・行の準備（純粋ロジック）。保存は src/app/(app)/import/actions.ts がパイプライン経由で行う。
import { parseCsv } from "./csv";
import { intakeAnimal, intakeCareRecord } from "./agents/intake";
import type { Draft } from "./agents/intake";
import { validateAnimal, validateCareRecord } from "./agents/validation";
import type { ValidationResult } from "./agents/validation";

export const MAX_IMPORT_ROWS = 200;
export const MAX_IMPORT_BYTES = 1_000_000;

export type ImportKind = "animals" | "care-records";
export const IMPORT_KINDS: readonly ImportKind[] = ["animals", "care-records"];
export const isImportKind = (v: unknown): v is ImportKind => IMPORT_KINDS.includes(v as ImportKind);

export interface ImportColumn { key: string; header: string; note: string; sample: string }

export interface ImportSpec {
  kind: ImportKind;
  title: string;
  table: "animals" | "care_records";
  entityType: "animal" | "care_record";
  filename: string;
  columns: ImportColumn[];
}

export const IMPORT_SPECS: Record<ImportKind, ImportSpec> = {
  animals: {
    kind: "animals", title: "個体台帳", table: "animals", entityType: "animal", filename: "animals-template.csv",
    columns: [
      { key: "name", header: "名前", note: "確定には必須", sample: "サンプル太郎" },
      { key: "species", header: "種", note: "dog / cat / other_mammal / bird / reptile（確定には必須）", sample: "dog" },
      { key: "breed", header: "品種", note: "", sample: "柴犬" },
      { key: "sex", header: "性別", note: "male / female / unknown", sample: "male" },
      { key: "birth_date", header: "生年月日", note: "YYYY-MM-DD", sample: "2024-04-01" },
      { key: "microchip_no", header: "マイクロチップ番号", note: "15桁の数字（ハイフン・空白は除去）", sample: "392123456789012" },
      { key: "acquired_from", header: "入手元", note: "", sample: "サンプル繁殖場" },
      { key: "acquired_on", header: "入手日", note: "YYYY-MM-DD", sample: "2024-06-01" },
      { key: "notes", header: "備考", note: "", sample: "架空のサンプルデータ" },
    ],
  },
  "care-records": {
    kind: "care-records", title: "取引・保管記録", table: "care_records", entityType: "care_record", filename: "care-records-template.csv",
    columns: [
      { key: "record_date", header: "日付", note: "YYYY-MM-DD（確定には必須）", sample: "2026-04-01" },
      { key: "record_type", header: "種別", note: "boarding_start / boarding_end / sale / rental / exhibition / training / acquisition（確定には必須）", sample: "boarding_start" },
      { key: "animal_name", header: "動物名", note: "個体台帳に無い動物の名前（確定には動物名＋動物の種が必要）", sample: "サンプルちゃん" },
      { key: "animal_species", header: "動物の種", note: "dog / cat / other_mammal / bird / reptile", sample: "cat" },
      { key: "counterparty_name", header: "相手方", note: "飼い主・購入者など（確定には必須）", sample: "サンプル花子" },
      { key: "content", header: "内容", note: "", sample: "3泊の預かり（架空）" },
    ],
  },
};

export type ParsedImport =
  | { ok: false; error: string }
  | { ok: true; rows: { line: number; raw: Record<string, string> }[]; ignoredColumns: string[] };

/** 日本語ヘッダ・英語キーのどちらでも列を認識する */
export function parseImportCsv(kind: ImportKind, text: string): ParsedImport {
  const spec = IMPORT_SPECS[kind];
  let table: string[][];
  try {
    table = parseCsv(text);
  } catch (e) {
    return { ok: false, error: `CSV を読み取れませんでした: ${e instanceof Error ? e.message : "不明なエラー"}` };
  }
  if (table.length === 0) return { ok: false, error: "CSV が空です" };
  const [head, ...body] = table;
  const keyOf = new Map<string, string>();
  for (const c of spec.columns) {
    keyOf.set(c.key.toLowerCase(), c.key);
    keyOf.set(c.header, c.key);
  }
  const keys: (string | null)[] = [];
  const ignored: string[] = [];
  const seen = new Set<string>();
  for (const h of head) {
    const name = h.normalize("NFKC").trim();
    const k = keyOf.get(name) ?? keyOf.get(name.toLowerCase()) ?? null;
    if (k === null) {
      if (name !== "") ignored.push(name);
    } else if (seen.has(k)) {
      return { ok: false, error: `列「${name}」が重複しています` };
    } else seen.add(k);
    keys.push(k);
  }
  if (seen.size === 0) return { ok: false, error: "認識できる列がありません。テンプレートのヘッダ行を使ってください" };
  if (body.length === 0) return { ok: false, error: "データ行がありません" };
  if (body.length > MAX_IMPORT_ROWS) return { ok: false, error: `行数が上限（${MAX_IMPORT_ROWS}行）を超えています（${body.length}行）。分割してください` };
  const rows = body.map((cells, i) => {
    const raw: Record<string, string> = {};
    keys.forEach((k, j) => { if (k) raw[k] = cells[j] ?? ""; });
    return { line: i + 2, raw };
  });
  return { ok: true, rows, ignoredColumns: ignored };
}

export interface PreparedRow {
  draft: Draft<object>;
  /** 検証結果。取り込みは常に下書きとして保存するので status は 'draft' に固定済み */
  result: ValidationResult;
  /** 確定要件を満たしていれば true（取り込み後に画面で確定したい場合の目安） */
  wouldConfirm: boolean;
}

/** 行が実質空かどうか */
export function isBlankRow(raw: Record<string, string>): boolean {
  return Object.values(raw).every((v) => v.trim() === "");
}

/** 既存の Intake → Validation を通し、保存用に status を draft へ固定する */
export function prepareImportRow(kind: ImportKind, raw: Record<string, string>, today: string): PreparedRow {
  const draft: Draft<object> = kind === "animals" ? intakeAnimal(raw) : intakeCareRecord(raw);
  const validated =
    kind === "animals"
      ? validateAnimal(draft as ReturnType<typeof intakeAnimal>, today)
      : validateCareRecord(draft as ReturnType<typeof intakeCareRecord>, today);
  return { draft, result: { ...validated, status: "draft" }, wouldConfirm: validated.status === "confirmed" };
}

export function templateCsvRows(kind: ImportKind): { header: string[]; rows: string[][] } {
  const cols = IMPORT_SPECS[kind].columns;
  return { header: cols.map((c) => c.header), rows: [cols.map((c) => c.sample)] };
}
