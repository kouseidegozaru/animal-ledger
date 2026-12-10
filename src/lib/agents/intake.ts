/**
 * Intake（受付）エージェント
 *
 * Contract:
 *  - 責任: フォーム等の生入力を正規化し、「下書き（Draft）」を作る。それだけ。
 *  - 入力: 文字列キーの生入力（FormData を Object.fromEntries したもの等）。
 *  - 出力: 正規化済みデータ + 解釈できなかった項目名（unparsed）。status は常に 'draft'。
 *  - してはいけないこと: 検証の合否判定、確定（confirmed）への昇格、DB への書き込み。
 *    確定可否は Validation エージェントだけが決める。
 *  - 例外: 不正な入力でも投げない（解釈できない値は null にして unparsed に記録する）。
 */
import { BUSINESS_TYPES, CARE_TYPES, SEXES, SPECIES } from "../types";
import type { BusinessType, CareType, Sex, Species } from "../types";
import { isValidDate } from "../dates";

export type RawInput = Record<string, FormDataEntryValue | null | undefined>;

export interface Draft<T> {
  kind: DraftKind;
  status: "draft";
  data: T;
  /** 入力はあったが解釈できなかった項目（Validation が不備として扱う） */
  unparsed: string[];
}
export type DraftKind = "business" | "animal" | "care_record" | "daily_log" | "breeding_record";

// ---- 正規化ヘルパ（テストのため export） ----

/** 全角→半角（NFKC）、前後空白除去、空文字は null */
export function text(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const s = v.normalize("NFKC").trim();
  return s === "" ? null : s;
}

/** 自由記述は NFKC せず trim のみ（メモの表記を壊さない） */
export function freeText(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const s = v.trim();
  return s === "" ? null : s;
}

/** 'YYYY-MM-DD' / 'YYYY/M/D' / 'YYYY年M月D日' を正規化。空は {value:null, bad:false}、不正は bad:true */
export function parseDate(v: unknown): { value: string | null; bad: boolean } {
  const s = text(v);
  if (s === null) return { value: null, bad: false };
  const m = s.match(/^(\d{4})[-/.年](\d{1,2})[-/.月](\d{1,2})日?$/);
  if (!m) return { value: null, bad: true };
  const iso = `${m[1]}-${m[2].padStart(2, "0")}-${m[3].padStart(2, "0")}`;
  return isValidDate(iso) ? { value: iso, bad: false } : { value: null, bad: true };
}

export function parseBool(v: unknown): boolean {
  return v === "on" || v === "true" || v === "1" || v === true;
}

function parseEnum<T extends string>(v: unknown, allowed: readonly T[]): { value: T | null; bad: boolean } {
  const s = text(v);
  if (s === null) return { value: null, bad: false };
  return (allowed as readonly string[]).includes(s) ? { value: s as T, bad: false } : { value: null, bad: true };
}

export function parseInteger(v: unknown): { value: number | null; bad: boolean } {
  const s = text(v);
  if (s === null) return { value: null, bad: false };
  return /^\d{1,4}$/.test(s) ? { value: Number(s), bad: false } : { value: null, bad: true };
}

class Collector {
  unparsed: string[] = [];
  date(raw: RawInput, key: string): string | null {
    const r = parseDate(raw[key]);
    if (r.bad) this.unparsed.push(key);
    return r.value;
  }
  enum<T extends string>(raw: RawInput, key: string, allowed: readonly T[]): T | null {
    const r = parseEnum(raw[key], allowed);
    if (r.bad) this.unparsed.push(key);
    return r.value;
  }
  int(raw: RawInput, key: string): number | null {
    const r = parseInteger(raw[key]);
    if (r.bad) this.unparsed.push(key);
    return r.value;
  }
}

// ---- 各台帳の下書き作成 ----

export interface BusinessData {
  name: string | null;
  registration_number: string | null;
  prefecture: string | null;
  business_types: BusinessType[];
  handler_name: string | null;
}

export function intakeBusiness(raw: RawInput, types: unknown[] = []): Draft<BusinessData> {
  const c = new Collector();
  const list = types.map((t) => text(t)).filter((t): t is string => t !== null);
  const valid = list.filter((t): t is BusinessType => (BUSINESS_TYPES as readonly string[]).includes(t));
  if (valid.length !== list.length) c.unparsed.push("business_types");
  return {
    kind: "business",
    status: "draft",
    unparsed: c.unparsed,
    data: {
      name: text(raw.name),
      registration_number: text(raw.registration_number),
      prefecture: text(raw.prefecture),
      business_types: [...new Set(valid)],
      handler_name: text(raw.handler_name),
    },
  };
}

export interface AnimalData {
  name: string | null;
  species: Species | null;
  breed: string | null;
  sex: Sex | null;
  birth_date: string | null;
  microchip_no: string | null;
  acquired_from: string | null;
  acquired_on: string | null;
  notes: string | null;
}

export function intakeAnimal(raw: RawInput): Draft<AnimalData> {
  const c = new Collector();
  return {
    kind: "animal",
    status: "draft",
    data: {
      name: text(raw.name),
      species: c.enum(raw, "species", SPECIES),
      breed: text(raw.breed),
      sex: c.enum(raw, "sex", SEXES),
      birth_date: c.date(raw, "birth_date"),
      microchip_no: text(raw.microchip_no)?.replace(/[\s-]/g, "") ?? null,
      acquired_from: text(raw.acquired_from),
      acquired_on: c.date(raw, "acquired_on"),
      notes: freeText(raw.notes),
    },
    unparsed: c.unparsed,
  };
}

export interface CareRecordData {
  record_date: string | null;
  animal_id: string | null;
  animal_name: string | null;
  animal_species: Species | null;
  counterparty_name: string | null;
  record_type: CareType | null;
  content: string | null;
}

export function intakeCareRecord(raw: RawInput): Draft<CareRecordData> {
  const c = new Collector();
  return {
    kind: "care_record",
    status: "draft",
    data: {
      record_date: c.date(raw, "record_date"),
      animal_id: text(raw.animal_id),
      animal_name: text(raw.animal_name),
      animal_species: c.enum(raw, "animal_species", SPECIES),
      counterparty_name: text(raw.counterparty_name),
      record_type: c.enum(raw, "record_type", CARE_TYPES),
      content: freeText(raw.content),
    },
    unparsed: c.unparsed,
  };
}

export interface DailyLogData {
  log_date: string | null;
  cleaned: boolean;
  disinfected: boolean;
  patrolled: boolean;
  performed_by: string | null;
  abnormality_notes: string | null;
}

export function intakeDailyLog(raw: RawInput): Draft<DailyLogData> {
  const c = new Collector();
  return {
    kind: "daily_log",
    status: "draft",
    data: {
      log_date: c.date(raw, "log_date"),
      cleaned: parseBool(raw.cleaned),
      disinfected: parseBool(raw.disinfected),
      patrolled: parseBool(raw.patrolled),
      performed_by: text(raw.performed_by),
      abnormality_notes: freeText(raw.abnormality_notes),
    },
    unparsed: c.unparsed,
  };
}

export interface BreedingData {
  mother_id: string | null;
  mating_date: string | null;
  sire_name: string | null;
  birth_date: string | null;
  litter_size: number | null;
  cesarean: boolean;
  vet_certificate: boolean;
  vet_diagnosis_note: string | null;
  age_exception_proof: boolean;
  notes: string | null;
}

export function intakeBreeding(raw: RawInput): Draft<BreedingData> {
  const c = new Collector();
  return {
    kind: "breeding_record",
    status: "draft",
    data: {
      mother_id: text(raw.mother_id),
      mating_date: c.date(raw, "mating_date"),
      sire_name: text(raw.sire_name),
      birth_date: c.date(raw, "birth_date"),
      litter_size: c.int(raw, "litter_size"),
      cesarean: parseBool(raw.cesarean),
      vet_certificate: parseBool(raw.vet_certificate),
      vet_diagnosis_note: freeText(raw.vet_diagnosis_note),
      age_exception_proof: parseBool(raw.age_exception_proof),
      notes: freeText(raw.notes),
    },
    unparsed: c.unparsed,
  };
}
