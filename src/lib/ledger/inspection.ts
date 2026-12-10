// 立入出力: 期間指定で全台帳を取得し、CSV 表（ledger ごと）に変換する
import type { LedgerContext } from "./context";
import type { AnimalRow, AuditRow, BreedingRow, CareRecordRow, DailyLogRow } from "../types";
import { CARE_TYPE_LABEL, SEX_LABEL, SPECIES_LABEL, STATUS_LABEL } from "../types";
import { toCsv, toCsvBody } from "../csv";
import type { CsvCell } from "../csv";
import { isValidDate } from "../dates";

export interface InspectionData {
  from: string;
  to: string;
  animals: AnimalRow[];
  care: CareRecordRow[];
  daily: DailyLogRow[];
  breeding: BreedingRow[];
  audit: AuditRow[];
}

export const LEDGER_KEYS = ["animals", "care", "daily", "breeding", "audit"] as const;
export type LedgerKey = (typeof LEDGER_KEYS)[number];

export function parsePeriod(from: string | null | undefined, to: string | null | undefined, today: string): { from: string; to: string } {
  const f = from && isValidDate(from) ? from : `${Number(today.slice(0, 4)) - 1}-04-01`;
  const t = to && isValidDate(to) ? to : today;
  return f <= t ? { from: f, to: t } : { from: t, to: f };
}

export async function loadInspectionData(ctx: LedgerContext, from: string, to: string): Promise<InspectionData> {
  const { supabase, business } = ctx;
  const b = business.id;
  const [animals, care, daily, breeding, audit] = await Promise.all([
    supabase.from("animals").select("*").eq("business_id", b).order("created_at"),
    supabase.from("care_records").select("*").eq("business_id", b).gte("record_date", from).lte("record_date", to).order("record_date"),
    supabase.from("daily_logs").select("*").eq("business_id", b).gte("log_date", from).lte("log_date", to).order("log_date"),
    // 繁殖: 交配日または出産日が期間内
    supabase.from("breeding_records").select("*").eq("business_id", b)
      .or(`and(mating_date.gte.${from},mating_date.lte.${to}),and(birth_date.gte.${from},birth_date.lte.${to})`).order("mating_date"),
    supabase.from("audit_logs").select("*").eq("business_id", b).gte("created_at", `${from}T00:00:00+09:00`).lte("created_at", `${to}T23:59:59.999+09:00`).order("id"),
  ]);
  return {
    from, to,
    animals: (animals.data ?? []) as AnimalRow[],
    care: (care.data ?? []) as CareRecordRow[],
    daily: (daily.data ?? []) as DailyLogRow[],
    breeding: (breeding.data ?? []) as BreedingRow[],
    audit: (audit.data ?? []) as AuditRow[],
  };
}

export interface Table { key: LedgerKey; title: string; header: string[]; rows: CsvCell[][] }

export function buildTables(d: InspectionData): Table[] {
  const animalName = new Map(d.animals.map((a) => [a.id, a.name]));
  const animalSpecies = new Map(d.animals.map((a) => [a.id, a.species]));
  const st = (s: "draft" | "confirmed") => STATUS_LABEL[s];
  return [
    {
      key: "animals", title: "個体台帳",
      header: ["名前", "種", "品種", "性別", "生年月日", "マイクロチップ番号", "入手元", "入手日", "備考", "状態"],
      rows: d.animals.map((a) => [a.name, a.species && SPECIES_LABEL[a.species], a.breed, a.sex && SEX_LABEL[a.sex], a.birth_date, a.microchip_no, a.acquired_from, a.acquired_on, a.notes, st(a.status)]),
    },
    {
      key: "care", title: "取引・保管記録台帳",
      header: ["日付", "種別", "動物名", "種", "相手方", "内容", "保存期限", "状態"],
      rows: d.care.map((r) => {
        const sp = r.animal_id ? animalSpecies.get(r.animal_id) : r.animal_species;
        return [r.record_date, r.record_type && CARE_TYPE_LABEL[r.record_type], (r.animal_id && animalName.get(r.animal_id)) || r.animal_name, sp && SPECIES_LABEL[sp], r.counterparty_name, r.content, r.retain_until, st(r.status)];
      }),
    },
    {
      key: "daily", title: "日次記録",
      header: ["日付", "清掃", "消毒", "巡回確認", "実施者", "異常メモ", "保存期限", "状態"],
      rows: d.daily.map((l) => [l.log_date, l.cleaned, l.disinfected, l.patrolled, l.performed_by, l.abnormality_notes, l.retain_until, st(l.status)]),
    },
    {
      key: "breeding", title: "繁殖実施状況記録台帳",
      header: ["母個体", "交配日", "交配相手", "出産日", "出産頭数", "帝王切開", "獣医師の証明書・診断書", "出産後の雌の状態・獣医師の診断結果", "満7歳時点の出産回数の証明", "備考", "保存期限", "状態"],
      rows: d.breeding.map((r) => [(r.mother_id && animalName.get(r.mother_id)) || null, r.mating_date, r.sire_name, r.birth_date, r.litter_size, r.cesarean, r.vet_certificate, r.vet_diagnosis_note, r.age_exception_proof, r.notes, r.retain_until, st(r.status)]),
    },
    {
      key: "audit", title: "監査ログ",
      header: ["日時", "操作", "対象", "対象ID", "実施者ID", "ハッシュ"],
      rows: d.audit.map((a) => [a.created_at, a.action, a.entity_type, a.entity_id, a.actor_id, a.entry_hash]),
    },
  ];
}

/** 全台帳を1ファイルにまとめた CSV（台帳ごとに見出し行＋空行で区切る） */
export function combinedCsv(d: InspectionData, tables: Table[]): string {
  const parts = tables.map((t) => `${toCsvBody(["■ " + t.title], [])}\r\n${toCsvBody(t.header, t.rows)}`);
  return `﻿立入出力,期間,${d.from},${d.to}\r\n\r\n${parts.join("\r\n\r\n")}\r\n`;
}

export function singleCsv(t: Table): string {
  return toCsv(t.header, t.rows);
}
