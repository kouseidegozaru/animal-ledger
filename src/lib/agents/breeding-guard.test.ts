import { describe, expect, it } from "vitest";
import { DOG_LIFETIME_BIRTH_LIMIT, evaluateBreeding, lifetimeBirths, summarizeMother } from "./breeding-guard";

const dog = { id: "m1", species: "dog", sex: "female", birth_date: "2021-01-01" } as const;
const births = (n: number, status: "confirmed" | "draft" = "confirmed") =>
  Array.from({ length: n }, (_, i) => ({ id: `b${i}`, mother_id: "m1", birth_date: `202${i}-06-01`, status }));
const codes = (w: { code: string }[]) => w.map((x) => x.code);

describe("BreedingGuard: 犬の生涯出産回数", () => {
  it("上限は6回", () => expect(DOG_LIFETIME_BIRTH_LIMIT).toBe(6));
  it("確定済みで出産日のある記録だけを数える（下書き・他個体は除外）", () => {
    const h = [...births(2), ...births(3, "draft"), { id: "x", mother_id: "other", birth_date: "2020-01-01", status: "confirmed" as const }, { id: "y", mother_id: "m1", birth_date: null, status: "confirmed" as const }];
    expect(lifetimeBirths(h, "m1")).toBe(2);
  });
  it("5回出産済みで6回目の出産を記録 → 上限到達の警告（エラーではない）", () => {
    const w = evaluateBreeding(dog, births(5), { mating_date: "2026-01-01", birth_date: "2026-03-05", cesarean: false, vet_certificate: false });
    expect(codes(w)).toContain("lifetime_limit_reached");
    expect(w.some((x) => x.level === "error")).toBe(false);
  });
  it("6回出産済みで7回目 → 上限超過エラー", () => {
    const w = evaluateBreeding(dog, births(6), { mating_date: "2026-01-01", birth_date: "2026-03-05", cesarean: false, vet_certificate: false });
    expect(w.find((x) => x.code === "lifetime_limit_exceeded")?.level).toBe("error");
  });
  it("6回出産済みの母の新規交配 → 交配不可の警告（エラー）", () => {
    const w = evaluateBreeding(dog, births(6), { mating_date: "2026-01-01", birth_date: null, cesarean: false, vet_certificate: false });
    expect(w.find((x) => x.code === "mating_blocked_at_limit")?.level).toBe("error");
  });
  it("5回出産済みの母の交配 → 次で上限の注意", () => {
    const w = evaluateBreeding(dog, births(5), { mating_date: "2026-01-01", birth_date: null, cesarean: false, vet_certificate: false });
    expect(codes(w)).toContain("lifetime_limit_next");
  });
  it("編集中の記録自身は二重に数えない", () => {
    const h = births(6);
    const w = evaluateBreeding(dog, h, { id: "b5", mating_date: "2025-01-01", birth_date: "2025-06-01", cesarean: false, vet_certificate: false });
    expect(codes(w)).not.toContain("lifetime_limit_exceeded");
  });
  it("犬以外は上限チェック対象外（info）", () => {
    const w = evaluateBreeding({ ...dog, species: "cat" }, births(9), { mating_date: "2026-01-01", birth_date: "2026-03-01", cesarean: false, vet_certificate: false });
    expect(codes(w)).toEqual(["mother_not_dog"]);
  });
});

describe("BreedingGuard: 交配年齢・帝王切開", () => {
  const base = { birth_date: null, cesarean: false, vet_certificate: false };
  it("若齢（12か月未満）で警告", () => {
    expect(codes(evaluateBreeding(dog, [], { ...base, mating_date: "2021-10-01" }))).toContain("mating_too_young");
  });
  it("満6歳以上で警告", () => {
    expect(codes(evaluateBreeding(dog, [], { ...base, mating_date: "2027-01-01" }))).toContain("mating_too_old");
  });
  it("適齢なら年齢警告なし", () => {
    const w = evaluateBreeding(dog, [], { ...base, mating_date: "2024-01-01" });
    expect(codes(w)).not.toContain("mating_too_old");
    expect(codes(w)).not.toContain("mating_too_young");
  });
  it("母の生年月日が無ければ年齢を確認できない旨を警告", () => {
    expect(codes(evaluateBreeding({ ...dog, birth_date: null }, [], { ...base, mating_date: "2024-01-01" }))).toContain("mother_birth_date_unknown");
  });
  it("帝王切開で獣医師証明が無いと警告", () => {
    const w = evaluateBreeding(dog, [], { mating_date: "2024-01-01", birth_date: "2024-03-01", cesarean: true, vet_certificate: false });
    expect(codes(w)).toContain("cesarean_no_certificate");
  });
  it("母がオスならエラー", () => {
    expect(evaluateBreeding({ ...dog, sex: "male" }, [], { ...base, mating_date: "2024-01-01" })[0].level).toBe("error");
  });
});

describe("summarizeMother", () => {
  it("6回で交配不可、5回で注意、犬以外は上限なし", () => {
    expect(summarizeMother(dog, births(6)).warnings[0].level).toBe("error");
    expect(summarizeMother(dog, births(5)).warnings[0].level).toBe("warning");
    expect(summarizeMother(dog, births(2)).warnings).toEqual([]);
    expect(summarizeMother({ ...dog, species: "cat" }, births(6)).limit).toBeNull();
  });
});
