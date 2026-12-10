// 架空のサンプルデータ（実在の個人・動物・事業所とは無関係）。
// Node から直接読み込めるよう、型以外の import は拡張子付きの相対パスのみ。
import { addYears } from "../src/lib/dates.ts";

const addDays = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

export interface SeedData {
  business: { name: string; registration_number: string; prefecture: string; business_types: string[]; handler_name: string };
  animals: Record<string, unknown>[];
  care: Record<string, unknown>[];
  daily: Record<string, unknown>[];
  breeding: Record<string, unknown>[];
}

export function buildSampleData(today: string): SeedData {
  const fy = Number(today.slice(5, 7)) >= 4 ? Number(today.slice(0, 4)) : Number(today.slice(0, 4)) - 1;
  const ret = (d: string) => addYears(d, 5);
  const animals = [
    { key: "momo", name: "モモ", species: "dog", breed: "トイプードル", sex: "female", birth_date: "2019-03-01", microchip_no: "392000000000001", acquired_from: "自家繁殖", acquired_on: "2019-05-01", notes: "サンプルデータ" },
    { key: "hana", name: "ハナ", species: "dog", breed: "ミニチュアダックス", sex: "female", birth_date: "2018-01-10", microchip_no: "392000000000002", acquired_from: "サンプル繁殖場", acquired_on: "2018-04-01", notes: "サンプルデータ（出産6回・上限到達の例）" },
    { key: "taro", name: "タロウ", species: "dog", breed: "トイプードル", sex: "male", birth_date: "2020-02-14", microchip_no: "392000000000003", acquired_from: "サンプル繁殖場", acquired_on: "2020-05-01", notes: "種オス" },
    { key: "mike", name: "ミケ", species: "cat", breed: "雑種", sex: "female", birth_date: "2023-08-20", microchip_no: "392000000000004", acquired_from: "サンプル保護団体", acquired_on: "2023-12-01", notes: "サンプルデータ" },
    { key: "pyon", name: "ピョン", species: "other_mammal", breed: "ネザーランドドワーフ", sex: "unknown", birth_date: "2025-04-01", microchip_no: null, acquired_from: "サンプル繁殖者", acquired_on: "2025-07-01", notes: null },
  ].map((a) => ({ ...a, status: "confirmed", issues: [] }));

  const care: Record<string, unknown>[] = [
    { d: addDays(today, -200), t: "acquisition", a: "pyon", who: "サンプル繁殖者（架空）", c: "仕入れ" },
    { d: addDays(today, -120), t: "boarding_start", a: "mike", who: "山田 花子（架空）", c: "3泊預かり" },
    { d: addDays(today, -117), t: "boarding_end", a: "mike", who: "山田 花子（架空）", c: "返却" },
    { d: addDays(today, -90), t: "sale", a: "pyon", who: "佐藤 一郎（架空）", c: "販売・契約書交付済み" },
    { d: addDays(today, -60), t: "boarding_start", a: null, name: "ココ", sp: "dog", who: "鈴木 次郎（架空）", c: "ペットホテル 2泊" },
    { d: addDays(today, -58), t: "boarding_end", a: null, name: "ココ", sp: "dog", who: "鈴木 次郎（架空）", c: "返却" },
    { d: addDays(today, -30), t: "sale", a: null, name: "モカ（子犬）", sp: "dog", who: "高橋 三郎（架空）", c: "子犬の販売" },
    { d: addDays(today, -10), t: "training", a: null, name: "ポチ", sp: "dog", who: "伊藤 四郎（架空）", c: "しつけ訓練 1週間" },
    { d: `${fy - 1}-12-15`, t: "sale", a: null, name: "ルナ", sp: "cat", who: "田中 五郎（架空）", c: "前年度の販売" },
  ].map((r) => ({
    animalKey: r.a, record_date: r.d, record_type: r.t, counterparty_name: r.who, content: r.c,
    animal_name: r.a ? null : r.name, animal_species: r.a ? null : r.sp, retain_until: ret(r.d), status: "confirmed", issues: [],
  }));
  // 不備のある下書きの例（相手方が未入力 → 下書き止まり）
  care.push({
    animalKey: null, record_date: addDays(today, -3), record_type: "boarding_start", counterparty_name: null, content: "相手方の氏名を後で確認",
    animal_name: "チョコ", animal_species: "dog", retain_until: ret(addDays(today, -3)), status: "draft",
    issues: [{ field: "counterparty_name", severity: "error", message: "相手方（飼い主・購入者等）の氏名は必須です" }],
  });

  // 日次記録: 昨日まで14日分（今日は未記録 → ダッシュボードの未記録表示の例）
  const daily = Array.from({ length: 14 }, (_, i) => {
    const d = addDays(today, -(i + 1));
    return {
      log_date: d, cleaned: true, disinfected: i !== 4, patrolled: true, performed_by: "サンプル 太郎（架空）",
      abnormality_notes: i === 6 ? "ケージの扉のゆるみを修理" : null, retain_until: ret(d), status: "confirmed",
      issues: i === 4 ? [{ field: "disinfected", severity: "warning", message: "消毒が未実施として記録されます" }] : [],
    };
  });

  const birth = (key: string, mating: string, born: string, litter: number, extra: Record<string, unknown> = {}) => ({
    motherKey: key, mating_date: mating, sire_name: "タロウ", birth_date: born, litter_size: litter,
    cesarean: false, vet_certificate: false, vet_diagnosis_note: null, age_exception_proof: false, notes: null, retain_until: ret(born), status: "confirmed", issues: [], ...extra,
  });
  const breeding = [
    // モモ: 5回出産 → 「あと1回で上限」の注意
    birth("momo", "2020-03-10", "2020-05-12", 3),
    birth("momo", "2021-04-05", "2021-06-07", 4),
    birth("momo", "2022-04-08", "2022-06-10", 2, { cesarean: true, vet_certificate: true, vet_diagnosis_note: "術後の経過良好。母体・仔ともに異常なし（獣医師診断）", notes: "獣医師の診断書あり" }),
    birth("momo", "2023-05-01", "2023-07-03", 3),
    birth("momo", "2024-04-02", "2024-06-04", 4),
    // ハナ: 6回出産 → 上限到達（これ以上の交配は不可）
    birth("hana", "2019-02-01", "2019-04-05", 3),
    birth("hana", "2019-12-01", "2020-02-02", 4),
    birth("hana", "2020-10-01", "2020-12-03", 3),
    birth("hana", "2021-08-01", "2021-10-03", 2, { cesarean: true, vet_certificate: false, notes: "証明書の取得を確認する" }),
    birth("hana", "2022-06-01", "2022-08-03", 4),
    birth("hana", "2023-04-01", "2023-06-03", 3),
  ];

  return {
    business: { name: "サンプル動物ケア（架空）", registration_number: "第00-0000号（架空）", prefecture: "東京都", business_types: ["boarding", "sales", "training"], handler_name: "サンプル 太郎（架空）" },
    animals, care, daily, breeding,
  };
}
