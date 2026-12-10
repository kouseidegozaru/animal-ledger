// ドメイン型・ラベル。DB の値は英語コード、画面表示は日本語ラベル。

export const SPECIES = ["dog", "cat", "other_mammal", "bird", "reptile"] as const;
export type Species = (typeof SPECIES)[number];
export const SPECIES_LABEL: Record<Species, string> = {
  dog: "犬",
  cat: "猫",
  other_mammal: "その他哺乳類",
  bird: "鳥類",
  reptile: "爬虫類",
};

export const SEXES = ["male", "female", "unknown"] as const;
export type Sex = (typeof SEXES)[number];
export const SEX_LABEL: Record<Sex, string> = { male: "オス", female: "メス", unknown: "不明" };

export const BUSINESS_TYPES = [
  "boarding",
  "sales",
  "rental",
  "exhibition",
  "training",
  "acquired_care",
] as const;
export type BusinessType = (typeof BUSINESS_TYPES)[number];
export const BUSINESS_TYPE_LABEL: Record<BusinessType, string> = {
  boarding: "保管",
  sales: "販売",
  rental: "貸出し",
  exhibition: "展示",
  training: "訓練",
  acquired_care: "譲受飼養",
};

export const CARE_TYPES = [
  "boarding_start",
  "boarding_end",
  "sale",
  "rental",
  "exhibition",
  "training",
  "acquisition",
] as const;
export type CareType = (typeof CARE_TYPES)[number];
export const CARE_TYPE_LABEL: Record<CareType, string> = {
  boarding_start: "預かり開始",
  boarding_end: "預かり終了",
  sale: "販売",
  rental: "貸出し",
  exhibition: "展示",
  training: "訓練",
  acquisition: "譲受",
};
/** 定期報告の「区分」。預かり開始/終了は同じ「保管」区分にまとめる */
export const CARE_CATEGORY_LABEL: Record<CareType, string> = {
  boarding_start: "保管",
  boarding_end: "保管",
  sale: "販売",
  rental: "貸出し",
  exhibition: "展示",
  training: "訓練",
  acquisition: "譲受飼養",
};

export type RecordStatus = "draft" | "confirmed";
export const STATUS_LABEL: Record<RecordStatus, string> = { draft: "下書き", confirmed: "確定" };

export interface Issue {
  field: string;
  message: string;
  severity: "error" | "warning";
}

interface RowBase {
  id: string;
  business_id: string;
  status: RecordStatus;
  issues: Issue[];
  created_at: string;
  updated_at: string;
}

export interface BusinessRow {
  id: string;
  owner_id: string;
  name: string;
  registration_number: string | null;
  prefecture: string | null;
  business_types: BusinessType[];
  handler_name: string | null;
  created_at: string;
}

export interface AnimalRow extends RowBase {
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

export interface CareRecordRow extends RowBase {
  record_date: string | null;
  animal_id: string | null;
  animal_name: string | null;
  animal_species: Species | null;
  counterparty_name: string | null;
  record_type: CareType | null;
  content: string | null;
  retain_until: string | null;
}

export interface DailyLogRow extends RowBase {
  log_date: string | null;
  cleaned: boolean;
  disinfected: boolean;
  patrolled: boolean;
  performed_by: string | null;
  abnormality_notes: string | null;
  retain_until: string | null;
}

export interface BreedingRow extends RowBase {
  mother_id: string | null;
  mating_date: string | null;
  sire_name: string | null;
  birth_date: string | null;
  litter_size: number | null;
  cesarean: boolean;
  vet_certificate: boolean;
  /** 出産後の雌の状態・獣医師の診断結果 */
  vet_diagnosis_note: string | null;
  /** 満7歳時点で生涯出産回数が規定未満（犬6回未満／猫10回未満）である証明があるか */
  age_exception_proof: boolean;
  notes: string | null;
  retain_until: string | null;
}

export interface AuditRow {
  id: number;
  business_id: string;
  actor_id: string;
  action: "create" | "update" | "confirm" | "delete";
  entity_type: string;
  entity_id: string;
  payload: Record<string, unknown>;
  created_at: string;
  prev_hash: string;
  entry_hash: string;
}

export interface ReportSubmissionRow {
  id: string;
  business_id: string;
  fiscal_year: number;
  status: "draft" | "submitted";
  summary: unknown;
  summary_digest: string | null;
  confirmed_by: string | null;
  confirmed_at: string | null;
}
