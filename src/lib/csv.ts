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
