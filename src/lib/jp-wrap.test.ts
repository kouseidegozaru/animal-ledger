import { describe, expect, it } from "vitest";
import { jpParts } from "./jp-wrap";

const render = (s: string) => jpParts(s).map((p) => (p.kind === "wbr" ? "/" : p.kind === "nowrap" ? `[${p.text}]` : p.text)).join("");

describe("jpParts", () => {
  it("文節の切れ目に改行候補を入れる", () => {
    expect(render("全台帳をCSVで出力できます。")).toBe("全台帳を/CSVで/出力できます。");
  });
  it("数字つきの固まりを分断しない", () => {
    expect(render("月額980円（税込）、登録から30日間は無料")).toBe("[月額980円（税込）]、/登録から/[30日間]は/無料");
    expect(render("様式第11の2にまとめる")).toContain("[様式第11の2]");
    expect(render("5月30日")).toBe("[5月30日]");
  });
  it("句読点の直前には改行候補を入れず、手動の | は候補になる", () => {
    expect(render("台帳。")).toBe("台帳。");
    expect(render("第一種動物取扱業の|ための、")).toBe("第一種動物取扱業の/ための、");
  });
  it("元の文字列を失わない", () => {
    const s = "ペットホテル・トリミング、販売（犬・猫）まで。5年分を保管する。";
    const joined = jpParts(s).map((p) => (p.kind === "wbr" ? "" : p.text)).join("");
    expect(joined).toBe(s);
  });
});
