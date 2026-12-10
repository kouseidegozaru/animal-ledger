/**
 * BreedingGuard（繁殖ガード）エージェント
 *
 * Contract:
 *  - 責任: 繁殖記録に対し、環境省の基準に基づく (1) 犬の生涯出産回数の上限、(2) 犬・猫の交配年齢の上限、
 *    (3) 帝王切開時の証明書・診断書の有無、について警告を出す。
 *  - 入力: 母個体（種・性別・生年月日）、その母の確定済み繁殖記録、評価対象の記録。
 *  - 出力: BreedingWarning[]（level: error=基準超過の可能性 / warning=注意 / info=補足）。
 *  - してはいけないこと: 記録の保存可否を決める（警告するだけで、実際に起きた事実の記録は妨げない）、
 *    データの書き換え、DB 書き込み。純粋関数である。
 *
 * 基準（出典: 環境省「第一種動物取扱業者の規制」https://www.env.go.jp/nature/dobutsu/aigo/1_law/trader.html、
 *       環境省「動物取扱業における犬猫の飼養管理基準の解釈と運用指針」、繁殖実施状況記録台帳 参考様式第10）:
 *  - 交配年齢の上限（犬・猫）: 交配時の雌の年齢は「6歳以下」が基準。満7歳以上（84か月以上）で警告する。
 *    ただし「満7歳時点で生涯出産回数が規定未満（犬6回未満／猫10回未満）である証明」がある場合は
 *    満8歳未満（96か月未満）まで可。証明の有無は繁殖記録の age_exception_proof で受ける。
 *  - 交配年齢の下限: 法令に下限の規定は無い。12か月未満は法令の基準ではない一般的な注意喚起（info）に留める。
 *  - 生涯出産回数の上限: 犬のみ6回。猫には上限規定が無いので適用しない。
 *  - 帝王切開: 出産後の雌の状態・獣医師の診断結果（vet_diagnosis_note）を記録し、
 *    出生証明書・診断書が無い場合は警告する（証明書・診断書は5年間保存）。
 *  - 数値は最終確認が必要（画面に注意書きを出す）。閾値は下の定数に集約する。
 */
import type { AnimalRow, BreedingRow } from "../types";
import { monthsBetween } from "../dates";

/** 犬の生涯出産回数の上限 */
export const DOG_LIFETIME_BIRTH_LIMIT = 6;
/** 「満7歳時点の出産回数が規定未満」の証明に使う閾値（説明・UI注記用）。犬は6回未満 */
export const DOG_AGE_EXCEPTION_BIRTH_THRESHOLD = 6;
/** 同、猫は10回未満（猫に生涯出産回数の上限規定は無い） */
export const CAT_AGE_EXCEPTION_BIRTH_THRESHOLD = 10;
/** 一般的な注意喚起（法令の基準ではない）: 交配時の月齢がこれ未満なら info */
export const MATING_YOUNG_NOTE_MONTHS = 12;
/** 交配時の年齢（月）がこれ以上だと警告（満7歳）。基準は「6歳以下」 */
export const MATING_MAX_AGE_MONTHS = 84;
/** 満7歳時点の出産回数証明がある場合に警告となる年齢（月）（満8歳） */
export const MATING_MAX_AGE_MONTHS_WITH_PROOF = 96;

export interface BreedingWarning {
  level: "error" | "warning" | "info";
  code:
    | "mother_not_female"
    | "lifetime_limit_exceeded"
    | "lifetime_limit_reached"
    | "lifetime_limit_next"
    | "mating_blocked_at_limit"
    | "no_lifetime_limit"
    | "age_rule_not_applicable"
    | "mating_young_note"
    | "mating_too_old"
    | "mother_birth_date_unknown"
    | "cesarean_no_certificate";
  message: string;
}

type MotherInfo = Pick<AnimalRow, "id" | "species" | "sex" | "birth_date">;
type BreedingInput = Pick<BreedingRow, "mating_date" | "birth_date" | "cesarean" | "vet_certificate"> & {
  id?: string;
  /** 満7歳時点で生涯出産回数が規定未満である証明があるか（未指定は無し） */
  age_exception_proof?: boolean;
};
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
  const isDog = mother.species === "dog";
  const isCat = mother.species === "cat";

  if (mother.sex === "male") {
    out.push({ level: "error", code: "mother_not_female", message: "母個体の性別が「オス」になっています" });
  }

  if (candidate.cesarean && !candidate.vet_certificate) {
    out.push({
      level: "warning",
      code: "cesarean_no_certificate",
      message: "帝王切開の記録ですが、獣医師の出生証明書・診断書が「無」になっています。取得と保管をご確認ください（証明書・診断書は5年間保存が必要です）",
    });
  }

  // 生涯出産回数の上限は犬のみ。猫には上限規定が無い
  if (isDog) {
    pushLifetimeWarnings(out, existing, candidate);
  } else if (isCat) {
    out.push({ level: "info", code: "no_lifetime_limit", message: "猫には生涯出産回数の上限はありません（交配年齢の基準は猫にも適用されます）" });
  }

  // 交配年齢は犬・猫に適用（交配日が無ければ出産日で代用せず、評価しない）
  if (isDog || isCat) {
    if (candidate.mating_date) pushAgeWarnings(out, mother, candidate, isDog);
  } else {
    out.push({ level: "info", code: "age_rule_not_applicable", message: "犬・猫以外の動物のため、生涯出産回数と交配年齢のチェックは行いません" });
  }
  return out;
}

function pushLifetimeWarnings(out: BreedingWarning[], existing: number, candidate: BreedingInput) {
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
        message: `すでに生涯出産回数が上限（${DOG_LIFETIME_BIRTH_LIMIT}回）に達しています。交配は基準に反する可能性があります`,
      });
    } else if (existing === DOG_LIFETIME_BIRTH_LIMIT - 1) {
      out.push({
        level: "warning",
        code: "lifetime_limit_next",
        message: `生涯出産回数は${existing}回です。次の出産で上限（${DOG_LIFETIME_BIRTH_LIMIT}回）に達します`,
      });
    }
  }
}

function pushAgeWarnings(out: BreedingWarning[], mother: MotherInfo, candidate: BreedingInput, isDog: boolean) {
  if (!mother.birth_date || !candidate.mating_date) {
    out.push({ level: "warning", code: "mother_birth_date_unknown", message: "母個体の生年月日が未登録のため、交配年齢を確認できません" });
    return;
  }
  const months = monthsBetween(mother.birth_date, candidate.mating_date);
  const years = Math.floor(months / 12);
  const proof = candidate.age_exception_proof === true;
  const limitMonths = proof ? MATING_MAX_AGE_MONTHS_WITH_PROOF : MATING_MAX_AGE_MONTHS;
  if (months >= limitMonths) {
    const threshold = isDog ? DOG_AGE_EXCEPTION_BIRTH_THRESHOLD : CAT_AGE_EXCEPTION_BIRTH_THRESHOLD;
    out.push({
      level: "warning",
      code: "mating_too_old",
      message: proof
        ? `交配時の年齢が満${years}歳です。満7歳時点の出産回数の証明があっても、満8歳未満までが基準です`
        : `交配時の年齢が満${years}歳です。基準は6歳以下です（満7歳時点で生涯出産回数が${threshold}回未満であることの証明があれば、満8歳未満まで可能です）`,
    });
  } else if (months < MATING_YOUNG_NOTE_MONTHS) {
    out.push({
      level: "info",
      code: "mating_young_note",
      message: `交配時の月齢は${months}か月です。これは法令の基準ではなく一般的な注意喚起です（法令では交配年齢の下限は定められていません）`,
    });
  }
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
