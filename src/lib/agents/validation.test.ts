import { describe, expect, it } from "vitest";
import { intakeAnimal, intakeBreeding, intakeCareRecord, intakeDailyLog, parseDate } from "./intake";
import { validateAnimal, validateBreeding, validateCareRecord, validateDailyLog } from "./validation";

const TODAY = "2026-12-10";

describe("Intake: 正規化", () => {
  it("全角数字・スラッシュ日付を正規化し、空文字は null にする", () => {
    const d = intakeCareRecord({ record_date: "２０２６/１２/５", counterparty_name: "  山田　太郎 ", animal_name: "" });
    expect(d.status).toBe("draft");
    expect(d.data.record_date).toBe("2026-12-05");
    expect(d.data.counterparty_name).toBe("山田 太郎");
    expect(d.data.animal_name).toBeNull();
  });
  it("解釈できない値は null にして unparsed に残す（例外を投げない）", () => {
    const d = intakeAnimal({ name: "ポチ", species: "dragon", birth_date: "2026-02-30" });
    expect(d.data.species).toBeNull();
    expect(d.data.birth_date).toBeNull();
    expect(d.unparsed.sort()).toEqual(["birth_date", "species"]);
    expect(parseDate("abc")).toEqual({ value: null, bad: true });
  });
});

describe("Validation: 必須項目・保存年限", () => {
  it("必須項目が揃った取引記録は確定し、保存期限は5年後", () => {
    const r = validateCareRecord(
      intakeCareRecord({ record_date: "2026-12-01", record_type: "sale", counterparty_name: "購入者A", animal_name: "ミケ", animal_species: "cat" }),
      TODAY,
    );
    expect(r.status).toBe("confirmed");
    expect(r.retainUntil).toBe("2031-12-01");
  });
  it("必須項目が欠けると下書き止まりになる", () => {
    const r = validateCareRecord(intakeCareRecord({ record_date: "2026-12-01" }), TODAY);
    expect(r.status).toBe("draft");
    expect(r.ok).toBe(false);
    expect(r.issues.map((i) => i.field)).toEqual(expect.arrayContaining(["record_type", "counterparty_name", "animal_name"]));
  });
  it("個体台帳に無い動物は種が必須", () => {
    const r = validateCareRecord(
      intakeCareRecord({ record_date: "2026-12-01", record_type: "boarding_start", counterparty_name: "B", animal_name: "ポチ" }),
      TODAY,
    );
    expect(r.status).toBe("draft");
    expect(r.issues.some((i) => i.field === "animal_species")).toBe(true);
  });
  it("未来の日付と解釈不能な日付は下書き", () => {
    expect(validateDailyLog(intakeDailyLog({ log_date: "2027-01-01", performed_by: "A" }), TODAY).status).toBe("draft");
    expect(validateDailyLog(intakeDailyLog({ log_date: "あした", performed_by: "A" }), TODAY).status).toBe("draft");
  });
  it("日次記録: 未実施項目は警告だが確定は妨げない", () => {
    const r = validateDailyLog(intakeDailyLog({ log_date: TODAY, performed_by: "A", cleaned: "on" }), TODAY);
    expect(r.status).toBe("confirmed");
    expect(r.issues.filter((i) => i.severity === "warning").map((i) => i.field)).toEqual(["disinfected", "patrolled"]);
  });
  it("保存年限を過ぎた古い日付は警告", () => {
    const r = validateDailyLog(intakeDailyLog({ log_date: "2020-01-01", performed_by: "A", cleaned: "on", disinfected: "on", patrolled: "on" }), TODAY);
    expect(r.issues.some((i) => i.severity === "warning" && i.field === "log_date")).toBe(true);
  });
  it("個体: 名前と種が必須", () => {
    expect(validateAnimal(intakeAnimal({ name: "ポチ" }), TODAY).status).toBe("draft");
    expect(validateAnimal(intakeAnimal({ name: "ポチ", species: "dog" }), TODAY).status).toBe("confirmed");
  });
  it("繁殖: 母個体必須、出産日と頭数はセット、出産日は交配日以降", () => {
    expect(validateBreeding(intakeBreeding({ mating_date: "2026-01-01" }), TODAY).status).toBe("draft");
    expect(validateBreeding(intakeBreeding({ mother_id: "m", birth_date: "2026-03-01" }), TODAY).status).toBe("draft");
    expect(validateBreeding(intakeBreeding({ mother_id: "m", mating_date: "2026-03-02", birth_date: "2026-03-01", litter_size: "3" }), TODAY).status).toBe("draft");
    const ok = validateBreeding(intakeBreeding({ mother_id: "m", mating_date: "2026-01-01", birth_date: "2026-03-05", litter_size: "4" }), TODAY);
    expect(ok.status).toBe("confirmed");
  });
});
