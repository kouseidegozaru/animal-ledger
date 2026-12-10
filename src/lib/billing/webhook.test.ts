import { describe, expect, it } from "vitest";
import { compactRow, rowFromCheckoutSession, rowFromSubscription, unixToIso } from "./webhook";

describe("rowFromCheckoutSession", () => {
  it("metadata の business_id と customer / subscription id を取り出す", () => {
    expect(rowFromCheckoutSession({ customer: "cus_1", subscription: "sub_1", metadata: { business_id: "b1" } })).toEqual({
      business_id: "b1", stripe_customer_id: "cus_1", stripe_subscription_id: "sub_1",
    });
  });
  it("展開済みオブジェクトでも id を取れる / client_reference_id にフォールバック", () => {
    const r = rowFromCheckoutSession({ customer: { id: "cus_2" }, subscription: null, client_reference_id: "b2" });
    expect(r).toMatchObject({ business_id: "b2", stripe_customer_id: "cus_2", stripe_subscription_id: null });
  });
  it("business_id が無ければ null", () => {
    expect(rowFromCheckoutSession({ customer: "cus_1", metadata: {} })).toBeNull();
  });
});

describe("rowFromSubscription", () => {
  it("status・期間を ISO 変換する（旧 API: サブスク直下）", () => {
    const r = rowFromSubscription({ id: "sub_1", customer: "cus_1", status: "trialing", trial_end: 1_800_000_000, current_period_end: 1_800_000_000, metadata: { business_id: "b1" } });
    expect(r).toEqual({
      business_id: "b1", stripe_customer_id: "cus_1", stripe_subscription_id: "sub_1", status: "trialing",
      trial_end: "2027-01-15T08:00:00.000Z", current_period_end: "2027-01-15T08:00:00.000Z",
    });
  });
  it("新 API: items の current_period_end を使う", () => {
    const r = rowFromSubscription({ id: "sub_1", status: "active", items: { data: [{ current_period_end: 1_800_000_000 }] }, metadata: { business_id: "b1" } });
    expect(r?.current_period_end).toBe("2027-01-15T08:00:00.000Z");
    expect(r?.trial_end).toBeNull();
  });
  it("deleted 相当の canceled も生の status で保存", () => {
    expect(rowFromSubscription({ id: "sub_1", status: "canceled", metadata: { business_id: "b1" } })?.status).toBe("canceled");
  });
  it("business_id が無ければ null", () => {
    expect(rowFromSubscription({ id: "sub_1", status: "active" })).toBeNull();
  });
});

describe("helpers", () => {
  it("unixToIso は数値以外で null", () => {
    expect(unixToIso(undefined)).toBeNull();
    expect(unixToIso(0)).toBe("1970-01-01T00:00:00.000Z");
  });
  it("compactRow は null/undefined を落として business_id は残す", () => {
    expect(compactRow({ business_id: "b", status: null, stripe_customer_id: "c" })).toEqual({ business_id: "b", stripe_customer_id: "c" });
  });
});
