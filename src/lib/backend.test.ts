import { describe, expect, it } from "vitest";
import { appBackend } from "./backend";

describe("APP_BACKEND（旧/新の切り替え）", () => {
  it("未設定・空・不明な値は旧（supabase）。本番の既定の挙動を変えない", () => {
    expect(appBackend({})).toBe("supabase");
    expect(appBackend({ APP_BACKEND: "" })).toBe("supabase");
    expect(appBackend({ APP_BACKEND: "supabase" })).toBe("supabase");
    expect(appBackend({ APP_BACKEND: "planetscal" })).toBe("supabase");
    expect(appBackend({ APP_BACKEND: "1" })).toBe("supabase");
  });
  it("planetscale を明示したときだけ新", () => {
    expect(appBackend({ APP_BACKEND: "planetscale" })).toBe("planetscale");
    expect(appBackend({ APP_BACKEND: " PlanetScale " })).toBe("planetscale");
  });
  it("引数なしでは process.env を読む（テスト実行環境では未設定 = 旧）", () => {
    expect(process.env.APP_BACKEND ?? "").toBe("");
    expect(appBackend()).toBe("supabase");
  });
});
