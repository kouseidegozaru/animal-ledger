import { describe, expect, it } from "vitest";
import { MAX_IMPORT_ROWS, isBlankRow, parseImportCsv, prepareImportRow, templateCsvRows } from "./import";
import { toCsv } from "./csv";

describe("parseImportCsv", () => {
  it("日本語ヘッダと英語キーのどちらも受け付け、行番号はヘッダ=1行目として付く", () => {
    const r = parseImportCsv("animals", "名前,species\nポチ,dog\nタマ,cat");
    expect(r).toMatchObject({ ok: true });
    if (r.ok) expect(r.rows).toEqual([
      { line: 2, raw: { name: "ポチ", species: "dog" } },
      { line: 3, raw: { name: "タマ", species: "cat" } },
    ]);
  });
  it("未知の列は無視して通知する", () => {
    const r = parseImportCsv("animals", "名前,foo\nポチ,x");
    expect(r.ok && r.ignoredColumns).toEqual(["foo"]);
  });
  it("認識できる列が無い／重複／空／データ行なしはエラー", () => {
    expect(parseImportCsv("animals", "foo,bar\n1,2").ok).toBe(false);
    expect(parseImportCsv("animals", "名前,name\nA,B").ok).toBe(false);
    expect(parseImportCsv("animals", "").ok).toBe(false);
    expect(parseImportCsv("animals", "名前").ok).toBe(false);
  });
  it("200行まで可、201行はエラー", () => {
    const mk = (n: number) => "name\n" + Array.from({ length: n }, (_, i) => `a${i}`).join("\n");
    expect(parseImportCsv("animals", mk(MAX_IMPORT_ROWS)).ok).toBe(true);
    expect(parseImportCsv("animals", mk(MAX_IMPORT_ROWS + 1)).ok).toBe(false);
  });
  it("引用符内のカンマ・改行を扱える", () => {
    const r = parseImportCsv("care-records", '日付,内容\n2026-04-01,"a,b\nc"');
    expect(r.ok && r.rows[0].raw.content).toBe("a,b\nc");
  });
  it("閉じていない引用符はエラー", () => {
    expect(parseImportCsv("animals", 'name\n"x').ok).toBe(false);
  });
  it("テンプレートをそのまま読み込める", () => {
    for (const kind of ["animals", "care-records"] as const) {
      const { header, rows } = templateCsvRows(kind);
      const r = parseImportCsv(kind, toCsv(header, rows));
      expect(r.ok && r.rows).toHaveLength(1);
    }
  });
});

describe("prepareImportRow", () => {
  const today = "2026-12-10";
  it("完全な行でも status は draft に固定（確定可能性は wouldConfirm に出る）", () => {
    const p = prepareImportRow("animals", { name: "ポチ", species: "dog" }, today);
    expect(p.result.status).toBe("draft");
    expect(p.wouldConfirm).toBe(true);
  });
  it("不備のある行は error issue を持ち wouldConfirm=false", () => {
    const p = prepareImportRow("animals", { name: "ポチ", species: "犬", birth_date: "2024-13-40" }, today);
    expect(p.wouldConfirm).toBe(false);
    expect(p.result.issues.some((i) => i.severity === "error")).toBe(true);
  });
  it("取引・保管: 種別が英語キーでなければ不備", () => {
    const ok = prepareImportRow("care-records", { record_date: "2026-04-01", record_type: "boarding_start", animal_name: "A", animal_species: "cat", counterparty_name: "B" }, today);
    expect(ok.wouldConfirm).toBe(true);
    expect(ok.result.retainUntil).toBe("2031-04-01");
    const bad = prepareImportRow("care-records", { record_date: "2026-04-01", record_type: "預かり開始" }, today);
    expect(bad.wouldConfirm).toBe(false);
  });
  it("空行判定", () => {
    expect(isBlankRow({ name: " ", species: "" })).toBe(true);
    expect(isBlankRow({ name: "a" })).toBe(false);
  });
});
