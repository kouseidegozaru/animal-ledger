import { describe, expect, it } from "vitest";
import { accessLevel, freeDaysLeft, shouldGrantCheckoutTrial } from "./access";

const created = "2026-01-01T00:00:00Z";
const at = (s: string) => new Date(s);

describe("accessLevel", () => {
  it("事業所作成から30日以内は initial_free で full", () => {
    const r = accessLevel({ businessCreatedAt: created, subscription: null, now: at("2026-01-20T00:00:00Z") });
    expect(r).toMatchObject({ level: "full", reason: "initial_free", freeDaysLeft: 11 });
  });
  it("ちょうど30日後の時刻までは full、直後は readonly", () => {
    expect(accessLevel({ businessCreatedAt: created, subscription: null, now: at("2026-01-31T00:00:00Z") }).level).toBe("full");
    const r = accessLevel({ businessCreatedAt: created, subscription: null, now: at("2026-01-31T00:00:01Z") });
    expect(r).toMatchObject({ level: "readonly", reason: "expired", freeDaysLeft: 0 });
  });
  it.each(["trialing", "active"])("無料期間後でも %s なら subscription で full", (status) => {
    const r = accessLevel({ businessCreatedAt: created, subscription: { status, currentPeriodEnd: null }, now: at("2026-06-01T00:00:00Z") });
    expect(r).toMatchObject({ level: "full", reason: "subscription" });
  });
  it.each(["past_due", "canceled", "incomplete", "unpaid", null])("無料期間後に %s なら readonly", (status) => {
    const r = accessLevel({ businessCreatedAt: created, subscription: { status, currentPeriodEnd: null }, now: at("2026-06-01T00:00:00Z") });
    expect(r).toMatchObject({ level: "readonly", reason: "expired" });
  });
  it("無料期間内なら canceled でも full（initial_free）", () => {
    const r = accessLevel({ businessCreatedAt: created, subscription: { status: "canceled", currentPeriodEnd: null }, now: at("2026-01-05T00:00:00Z") });
    expect(r).toMatchObject({ level: "full", reason: "initial_free" });
  });
});

describe("Checkout トライアル", () => {
  it("無料期間中は付けない・30日経過後のみ付ける", () => {
    expect(shouldGrantCheckoutTrial(created, at("2026-01-10T00:00:00Z"))).toBe(false);
    expect(shouldGrantCheckoutTrial(created, at("2026-02-15T00:00:00Z"))).toBe(true);
  });
  it("freeDaysLeft は負にならない", () => {
    expect(freeDaysLeft(created, at("2027-01-01T00:00:00Z"))).toBe(0);
  });
});
