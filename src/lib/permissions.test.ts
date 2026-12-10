import { describe, expect, it } from "vitest";
import { can, isUuid, normalizeEmail, resolveRole } from "./permissions";

describe("resolveRole", () => {
  it("登録 owner は members 行が無くても owner", () => {
    expect(resolveRole({ userId: "u1", ownerId: "u1" })).toBe("owner");
  });
  it("members の role を採用", () => {
    expect(resolveRole({ userId: "u2", ownerId: "u1", memberRole: "staff" })).toBe("staff");
    expect(resolveRole({ userId: "u2", ownerId: "u1", memberRole: "owner" })).toBe("owner");
  });
  it("メンバーでなければ null、不正な role も null", () => {
    expect(resolveRole({ userId: "u2", ownerId: "u1" })).toBeNull();
    expect(resolveRole({ userId: "u2", ownerId: "u1", memberRole: "admin" })).toBeNull();
  });
});

describe("can", () => {
  it("staff は台帳編集のみ", () => {
    expect(can("staff", "ledger:write")).toBe(true);
    expect(can("staff", "business:update")).toBe(false);
    expect(can("staff", "report:submit")).toBe(false);
    expect(can("staff", "members:manage")).toBe(false);
  });
  it("owner は全て可", () => {
    for (const a of ["ledger:write", "business:update", "report:submit", "members:manage"] as const) {
      expect(can("owner", a)).toBe(true);
    }
  });
  it("role なしは何も不可", () => {
    expect(can(null, "ledger:write")).toBe(false);
  });
});

describe("normalizeEmail / isUuid", () => {
  it("正規化と検証", () => {
    expect(normalizeEmail("  Foo@Example.COM ")).toBe("foo@example.com");
    expect(normalizeEmail("not-an-email")).toBeNull();
    expect(normalizeEmail(null)).toBeNull();
  });
  it("uuid 判定", () => {
    expect(isUuid("3f2b8c1e-9d4a-4b7e-8a11-0c5d6e7f8a9b")).toBe(true);
    expect(isUuid("abc")).toBe(false);
  });
});
