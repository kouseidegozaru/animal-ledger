// CSV 生成。Excel で文字化けしないよう UTF-8 BOM 付き、改行は CRLF。

export type CsvCell = string | number | boolean | null | undefined;

/** 表計算ソフトで数式として解釈される先頭文字を無害化（CSV インジェクション対策） */
function sanitize(s: string): string {
  return /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
}

export function csvCell(v: CsvCell): string {
  if (v === null || v === undefined) return "";
  if (typeof v === "number") return String(v);
  const s = sanitize(typeof v === "boolean" ? (v ? "はい" : "いいえ") : v);
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function toCsvBody(header: string[], rows: CsvCell[][]): string {
  return [header, ...rows].map((r) => r.map(csvCell).join(",")).join("\r\n");
}

export function toCsv(header: string[], rows: CsvCell[][]): string {
  return `﻿${toCsvBody(header, rows)}\r\n`;
}

export function csvResponse(filename: string, body: string): Response {
  return new Response(body, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Cache-Control": "no-store",
    },
  });
}

/**
 * CSV パーサ（RFC 4180 準拠 + 実用上の寛容さ）。
 * 引用符内のカンマ・改行・"" エスケープに対応。先頭の BOM は除去。改行は CRLF / LF / CR。
 * 完全な空行は無視する。引用符が閉じていない場合は例外。
 */
export function parseCsv(input: string): string[][] {
  const text = input.charCodeAt(0) === 0xfeff ? input.slice(1) : input;
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let inQuotes = false;
  let wasQuoted = false; // 現在のセルが引用符で始まったか（"" の空セルを空行と区別する）
  const endCell = () => {
    row.push(cell);
    cell = "";
    wasQuoted = false;
  };
  const endRow = () => {
    endCell();
    if (!(row.length === 1 && row[0] === "" && !rowHadQuote)) rows.push(row);
    row = [];
    rowHadQuote = false;
  };
  let rowHadQuote = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') { cell += '"'; i++; } else inQuotes = false;
      } else cell += ch;
    } else if (ch === '"' && cell === "" && !wasQuoted) {
      inQuotes = true; wasQuoted = true; rowHadQuote = true;
    } else if (ch === ",") {
      endCell();
    } else if (ch === "\r" || ch === "\n") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      endRow();
    } else cell += ch;
  }
  if (inQuotes) throw new Error("引用符（\"）が閉じていません。CSVの形式をご確認ください");
  if (cell !== "" || row.length > 0 || wasQuoted) endRow();
  return rows;
}
