import { describe, expect, it } from "vitest";
import { buildSampleData } from "../../scripts/seed-data";
import { intakeAnimal, intakeBreeding, intakeCareRecord, intakeDailyLog } from "./agents/intake";
import { validateAnimal, validateBreeding, validateCareRecord, validateDailyLog } from "./agents/validation";
import { evaluateBreeding, summarizeMother } from "./agents/breeding-guard";
import type { AnimalRow, BreedingRow } from "./types";

const TODAY = "2026-12-10";
const d = buildSampleData(TODAY);
const str = (o: Record<string, unknown>) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, typeof v === "boolean" ? (v ? "on" : "") : v == null ? "" : String(v)]));

describe("シードのサンプルデータ", () => {
  it("確定として投入する行は Validation を通る（下書きの例は1件だけ）", () => {
    for (const a of d.animals) expect(validateAnimal(intakeAnimal(str(a)), TODAY).status).toBe("confirmed");
    for (const l of d.daily) expect(validateDailyLog(intakeDailyLog(str(l)), TODAY).ok).toBe(true);
    const care = d.care.map((c) => validateCareRecord(intakeCareRecord(str({ ...c, animal_id: c.animalKey ? "x" : "" })), TODAY).status);
    expect(care.filter((s) => s === "draft")).toHaveLength(1);
    expect(d.care.filter((c) => c.status === "draft")).toHaveLength(1);
  });
  it("繁殖の例: モモ=5回(注意)、ハナ=6回(上限到達)。すべて Validation を通る", () => {
    for (const b of d.breeding) expect(validateBreeding(intakeBreeding(str({ ...b, mother_id: b.motherKey })), TODAY).ok).toBe(true);
    const rows = (key: string) => d.breeding.filter((b) => b.motherKey === key).map((b, i) => ({ id: `${key}${i}`, mother_id: key, birth_date: b.birth_date as string, status: "confirmed" as const }));
    const dog = (a: (typeof d.animals)[number]) => ({ id: a.key as string, species: "dog", sex: "female", birth_date: a.birth_date }) as unknown as AnimalRow;
    const momo = d.animals.find((a) => a.key === "momo")!;
    const hana = d.animals.find((a) => a.key === "hana")!;
    expect(summarizeMother(dog(momo), rows("momo") as unknown as BreedingRow[]).warnings[0].level).toBe("warning");
    expect(summarizeMother(dog(hana), rows("hana") as unknown as BreedingRow[]).warnings[0].level).toBe("error");
    // 交配年齢の警告が出ないこと（サンプルが不自然でない）
    for (const b of d.breeding) {
      const m = d.animals.find((a) => a.key === b.motherKey)!;
      const w = evaluateBreeding(dog(m), [], { mating_date: b.mating_date as string, birth_date: null, cesarean: false, vet_certificate: false });
      expect(w.map((x) => x.code)).not.toContain("mating_too_old");
      expect(w.map((x) => x.code)).not.toContain("mating_young_note");
    }
  });
});
