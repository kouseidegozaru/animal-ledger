/**
 * BreedingGuard（繁殖ガード）エージェント
 *
 * Contract:
 *  - 責任: 繁殖記録に対し、犬の生涯出産回数の上限（6回）と交配年齢の警告を出す。
 *  - 入力: 母個体（種・性別・生年月日）、その母の確定済み繁殖記録、評価対象の記録。
 *  - 出力: BreedingWarning[]（level: error=基準超過の可能性 / warning=注意 / info=補足）。
 *  - してはいけないこと: 記録の保存可否を決める（警告するだけで、実際に起きた事実の記録は妨げない）、
 *    データの書き換え、DB 書き込み。純粋関数である。
 *  - 数値は法令・基準の最終確認が必要（画面に注意書きを出す）。閾値は下の定数に集約する。
 */
import type { AnimalRow, BreedingRow } from "../types";
import { monthsBetween } from "../dates";

/** 犬の生涯出産回数の上限 */
export const DOG_LIFETIME_BIRTH_LIMIT = 6;
/** 交配時の年齢（月）が未満だと若齢の警告 */
export const MATING_MIN_AGE_MONTHS = 12;
/** 交配時の年齢（月）がこれ以上だと高齢の警告（満6歳） */
export const MATING_MAX_AGE_MONTHS = 72;

export interface BreedingWarning {
  level: "error" | "warning" | "info";
  code:
    | "mother_not_dog"
    | "mother_not_female"
    | "lifetime_limit_exceeded"
    | "lifetime_limit_reached"
    | "lifetime_limit_next"
    | "mating_blocked_at_limit"
    | "mating_too_young"
    | "mating_too_old"
    | "mother_birth_date_unknown"
    | "cesarean_no_certificate";
  message: string;
}

type MotherInfo = Pick<AnimalRow, "id" | "species" | "sex" | "birth_date">;
type BreedingInput = Pick<BreedingRow, "mating_date" | "birth_date" | "cesarean" | "vet_certificate"> & { id?: string };
type BreedingHistory = Pick<BreedingRow, "id" | "mother_id" | "birth_date" | "status">;

/** 母個体の生涯出産回数（確定済みで出産日のある記録の件数） */
export function lifetimeBirths(records: BreedingHistory[], motherId: string): number {
  return records.filter((r) => r.mother_id === motherId && r.status === "confirmed" && r.birth_date).length;
}

/**
 * @param history 母個体の既存記録（評価対象が既に含まれていても id で除外する）
 */
export function evaluateBreeding(mother: MotherInfo, history: BreedingHistory[], candidate: BreedingInput): BreedingWarning[] {
  const out: BreedingWarning[] = [];
  const others = history.filter((r) => !candidate.id || r.id !== candidate.id);
  const existing = lifetimeBirths(others, mother.id);

  if (mother.sex === "male") {
    out.push({ level: "error", code: "mother_not_female", message: "母個体がオスとして登録されています" });
  }

  if (candidate.cesarean && !candidate.vet_certificate) {
    out.push({
      level: "warning",
      code: "cesarean_no_certificate",
      message: "帝王切開ですが、獣医師の出生証明書・診断書が「無」です。取得・保管を確認してください",
    });
  }

  if (mother.species !== "dog") {
    out.push({ level: "info", code: "mother_not_dog", message: "犬以外のため、生涯出産回数の上限チェックは対象外です" });
    return out;
  }

  // 出産回数（この記録が出産を含む場合は +1）
  const total = existing + (candidate.birth_date ? 1 : 0);
  if (total > DOG_LIFETIME_BIRTH_LIMIT) {
    out.push({
      level: "error",
      code: "lifetime_limit_exceeded",
      message: `生涯出産回数が上限（${DOG_LIFETIME_BIRTH_LIMIT}回）を超えています（${total}回）`,
    });
  } else if (candidate.birth_date && total === DOG_LIFETIME_BIRTH_LIMIT) {
    out.push({
      level: "warning",
      code: "lifetime_limit_reached",
      message: `この出産で生涯出産回数が上限（${DOG_LIFETIME_BIRTH_LIMIT}回）に達します。以後の交配はできません`,
    });
  } else if (!candidate.birth_date) {
    if (existing >= DOG_LIFETIME_BIRTH_LIMIT) {
      out.push({
        level: "error",
        code: "mating_blocked_at_limit",
        message: `既に生涯出産回数が上限（${DOG_LIFETIME_BIRTH_LIMIT}回）に達しています。交配は基準に反する可能性があります`,
      });
    } else if (existing === DOG_LIFETIME_BIRTH_LIMIT - 1) {
      out.push({
        level: "warning",
        code: "lifetime_limit_next",
        message: `生涯出産回数は${existing}回です。次の出産で上限（${DOG_LIFETIME_BIRTH_LIMIT}回）に達します`,
      });
    }
  }

  // 交配年齢（交配日が無ければ出産日で代用せず、評価しない）
  if (candidate.mating_date) {
    if (!mother.birth_date) {
      out.push({
        level: "warning",
        code: "mother_birth_date_unknown",
        message: "母個体の生年月日が未登録のため、交配年齢を確認できません",
      });
    } else {
      const months = monthsBetween(mother.birth_date, candidate.mating_date);
      if (months < MATING_MIN_AGE_MONTHS) {
        out.push({
          level: "warning",
          code: "mating_too_young",
          message: `交配時の月齢が${months}か月です（${MATING_MIN_AGE_MONTHS}か月未満は若齢の可能性）`,
        });
      } else if (months >= MATING_MAX_AGE_MONTHS) {
        out.push({
          level: "warning",
          code: "mating_too_old",
          message: `交配時の年齢が${Math.floor(months / 12)}歳です（${MATING_MAX_AGE_MONTHS / 12}歳以上は高齢の可能性）`,
        });
      }
    }
  }
  return out;
}

export interface MotherSummary {
  motherId: string;
  lifetimeBirths: number;
  limit: number | null;
  /** 現時点の状態に対する警告（上限到達など） */
  warnings: BreedingWarning[];
}

/** 母個体ごとの現状サマリ（一覧・ダッシュボード用）。犬以外は limit=null */
export function summarizeMother(mother: MotherInfo, history: BreedingHistory[]): MotherSummary {
  const births = lifetimeBirths(history, mother.id);
  const warnings: BreedingWarning[] = [];
  if (mother.species === "dog") {
    if (births > DOG_LIFETIME_BIRTH_LIMIT) {
      warnings.push({ level: "error", code: "lifetime_limit_exceeded", message: `生涯出産回数が上限（${DOG_LIFETIME_BIRTH_LIMIT}回）を超えています（${births}回）` });
    } else if (births === DOG_LIFETIME_BIRTH_LIMIT) {
      warnings.push({ level: "error", code: "mating_blocked_at_limit", message: `生涯出産回数が上限（${DOG_LIFETIME_BIRTH_LIMIT}回）に達しています。これ以上の交配はできません` });
    } else if (births === DOG_LIFETIME_BIRTH_LIMIT - 1) {
      warnings.push({ level: "warning", code: "lifetime_limit_next", message: `あと1回の出産で上限（${DOG_LIFETIME_BIRTH_LIMIT}回）に達します` });
    }
  }
  return { motherId: mother.id, lifetimeBirths: births, limit: mother.species === "dog" ? DOG_LIFETIME_BIRTH_LIMIT : null, warnings };
}
