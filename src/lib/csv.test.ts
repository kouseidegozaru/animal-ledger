import { describe, expect, it } from "vitest";
import { parseCsv, toCsv } from "./csv";

describe("parseCsv", () => {
  it("基本: カンマ区切り・CRLF/LF/CR", () => {
    expect(parseCsv("a,b\r\n1,2\n3,4\r5,6")).toEqual([["a", "b"], ["1", "2"], ["3", "4"], ["5", "6"]]);
  });
  it("引用符内のカンマ・改行・エスケープ", () => {
    expect(parseCsv('a,"b,c","d\ne","f""g"\n')).toEqual([["a", "b,c", "d\ne", 'f"g']]);
  });
  it("BOM を除去し、空行を無視する", () => {
    expect(parseCsv("﻿x,y\n\n\n1,2\n\n")).toEqual([["x", "y"], ["1", "2"]]);
  });
  it("空セルと末尾の空セルを保持", () => {
    expect(parseCsv("a,,c,\n,,")).toEqual([["a", "", "c", ""], ["", "", ""]]);
  });
  it("引用符だけの空セルの行は空行ではない", () => {
    expect(parseCsv('""\n')).toEqual([[""]]);
  });
  it("末尾に改行が無くてもよい", () => {
    expect(parseCsv("a,b")).toEqual([["a", "b"]]);
  });
  it("閉じていない引用符は例外", () => {
    expect(() => parseCsv('a,"b')).toThrow();
  });
  it("空入力は空配列", () => {
    expect(parseCsv("")).toEqual([]);
  });
  it("toCsv の出力を往復できる（改行・引用符含む）", () => {
    const rows = [["東京, 犬", 'he said "hi"', "line1\nline2"]];
    expect(parseCsv(toCsv(["a", "b", "c"], rows)).slice(1)).toEqual(rows);
  });
});
