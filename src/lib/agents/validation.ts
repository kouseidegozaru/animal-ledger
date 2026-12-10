/**
 * Validation（検証）エージェント
 *
 * Contract:
 *  - 責任: 下書きが「確定台帳に載せてよいか」を判定する。必須項目・日付の整合・保存年限(5年)の算出。
 *  - 入力: Intake が作った Draft と、検証時の今日の日付（テスト容易性のため注入）。
 *  - 出力: ValidationResult。error が1つでもあれば status は 'draft'（下書き止まり）、
 *          なければ 'confirmed'。warning は確定を妨げないが記録に残す。
 *  - 失敗の既定は保守的: 判断できない／解釈できなかった項目は error 扱いで下書きにする。
 *  - してはいけないこと: データの書き換え・補完、DB 書き込み。純粋関数である。
 */
import type { Draft } from "./intake";
import type { AnimalData, BreedingData, BusinessData, CareRecordData, DailyLogData } from "./intake";
import type { Issue } from "../types";
import { addYears } from "../dates";

/** 記録台帳・帳簿の保存年限（年）。動物愛護管理法に基づく 5年 */
export const RETENTION_YEARS = 5;

export interface ValidationResult {
  status: "draft" | "confirmed";
  ok: boolean;
  issues: Issue[];
  /** 保存期限（記録日 + 5年）。記録日が無効な場合は null */
  retainUntil: string | null;
}

const err = (field: string, message: string): Issue => ({ field, message, severity: "error" });
const warn = (field: string, message: string): Issue => ({ field, message, severity: "warning" });

const FIELD_LABEL: Record<string, string> = {
  name: "名前",
  species: "種",
  sex: "性別",
  birth_date: "生年月日／出産日",
  acquired_on: "入手日",
  record_date: "日付",
  record_type: "種別",
  animal_species: "動物の種",
  log_date: "日付",
  mating_date: "交配日",
  litter_size: "出産頭数",
  business_types: "業種",
};

function finish(issues: Issue[], retainUntil: string | null): ValidationResult {
  const ok = !issues.some((i) => i.severity === "error");
  return { ok, status: ok ? "confirmed" : "draft", issues, retainUntil };
}

function unparsedIssues(unparsed: string[]): Issue[] {
  return unparsed.map((f) => err(f, `${FIELD_LABEL[f] ?? f}の入力形式を読み取れませんでした`));
}

function notFuture(issues: Issue[], field: string, value: string | null, today: string) {
  if (value && value > today) issues.push(err(field, `${FIELD_LABEL[field] ?? field}に未来の日付が入力されています`));
}

function retention(date: string | null, today: string, issues: Issue[], field: string): string | null {
  if (!date) return null;
  const until = addYears(date, RETENTION_YEARS);
  if (until < today) {
    issues.push(warn(field, `この日付は保存年限（${RETENTION_YEARS}年）を過ぎています。記録の内容をご確認ください`));
  }
  return until;
}

export function validateBusiness(draft: Draft<BusinessData>): ValidationResult {
  const d = draft.data;
  const issues = unparsedIssues(draft.unparsed);
  if (!d.name) issues.push(err("name", "事業所名は必須です"));
  if (d.business_types.length === 0) issues.push(warn("business_types", "業種が選択されていません"));
  return finish(issues, null);
}

export function validateAnimal(draft: Draft<AnimalData>, today: string): ValidationResult {
  const d = draft.data;
  const issues = unparsedIssues(draft.unparsed);
  if (!d.name) issues.push(err("name", "名前は必須です"));
  if (!d.species) issues.push(err("species", "種は必須です"));
  notFuture(issues, "birth_date", d.birth_date, today);
  notFuture(issues, "acquired_on", d.acquired_on, today);
  if (d.microchip_no && !/^\d{15}$/.test(d.microchip_no)) {
    issues.push(warn("microchip_no", "マイクロチップ番号は通常15桁の数字です。入力内容をご確認ください"));
  }
  return finish(issues, null);
}

export function validateCareRecord(draft: Draft<CareRecordData>, today: string): ValidationResult {
  const d = draft.data;
  const issues = unparsedIssues(draft.unparsed);
  if (!d.record_date) issues.push(err("record_date", "日付は必須です"));
  if (!d.record_type) issues.push(err("record_type", "種別は必須です"));
  if (!d.counterparty_name) issues.push(err("counterparty_name", "相手方（飼い主・購入者など）の氏名を入力してください"));
  if (!d.animal_id && !d.animal_name) issues.push(err("animal_name", "個体を選択するか、預かり動物名を入力してください"));
  if (!d.animal_id && d.animal_name && !d.animal_species) {
    issues.push(err("animal_species", "個体台帳に登録のない動物は、種の入力が必要です（定期報告の集計に使います）"));
  }
  notFuture(issues, "record_date", d.record_date, today);
  return finish(issues, retention(d.record_date, today, issues, "record_date"));
}

export function validateDailyLog(draft: Draft<DailyLogData>, today: string): ValidationResult {
  const d = draft.data;
  const issues = unparsedIssues(draft.unparsed);
  if (!d.log_date) issues.push(err("log_date", "日付は必須です"));
  if (!d.performed_by) issues.push(err("performed_by", "実施者は必須です"));
  notFuture(issues, "log_date", d.log_date, today);
  if (!d.cleaned) issues.push(warn("cleaned", "清掃は「未実施」として記録されます"));
  if (!d.disinfected) issues.push(warn("disinfected", "消毒は「未実施」として記録されます"));
  if (!d.patrolled) issues.push(warn("patrolled", "巡回確認（1日1回以上）は「未実施」として記録されます"));
  return finish(issues, retention(d.log_date, today, issues, "log_date"));
}

export function validateBreeding(draft: Draft<BreedingData>, today: string): ValidationResult {
  const d = draft.data;
  const issues = unparsedIssues(draft.unparsed);
  if (!d.mother_id) issues.push(err("mother_id", "母個体は必須です"));
  if (!d.mating_date && !d.birth_date) issues.push(err("mating_date", "交配日と出産日のどちらかを入力してください"));
  if (d.mating_date && d.birth_date && d.birth_date < d.mating_date) {
    issues.push(err("birth_date", "出産日が交配日より前になっています"));
  }
  if (d.birth_date && d.litter_size === null) issues.push(err("litter_size", "出産日を入力した場合は、出産頭数も入力してください"));
  if (!d.birth_date && d.litter_size !== null) issues.push(err("litter_size", "出産頭数を入力する場合は、出産日も入力してください"));
  notFuture(issues, "mating_date", d.mating_date, today);
  notFuture(issues, "birth_date", d.birth_date, today);
  return finish(issues, retention(d.birth_date ?? d.mating_date, today, issues, "mating_date"));
}
