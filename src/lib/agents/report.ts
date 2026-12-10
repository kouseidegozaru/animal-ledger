/**
 * Report（定期報告）エージェント
 *
 * Contract:
 *  - 責任: 年度（4/1〜翌3/31）の取引・保管記録を「区分 × 種」で集計し、様式第11の2（動物販売業者等定期報告届出書）の
 *    月別内訳を作り、CSV を作る。期限（毎年5月30日）までの日数を出す。
 *    出典: 環境省「第一種動物取扱業者の規制」https://www.env.go.jp/nature/dobutsu/aigo/1_law/trader.html
 *  - 入力: 確定済みの care_records（下書きは集計に含めず、件数だけ報告する）と、確定済みの animals（年度当初・年度末の所有数）。
 *  - 出力: ReportSummary（頭数・取引件数・様式第11の2の月別内訳）と、その内容の digest（sha256）。
 *
 *  様式第11の2の集計定義（個体単位で数える。同じ個体が同月に複数記録あっても1頭）:
 *  - 新規所有数: その月の record_type='acquisition' の確定記録の頭数。
 *  - 販売等数: その月の record_type が 'sale' または 'rental' の確定記録の頭数。
 *  - 死亡数: 現行の記録種別に死亡が無いため常に 0（今後の課題。画面・CSV に注記する）。
 *  - 年度当初所有数: acquired_on が年度開始日（4/1）の前日までにある確定済み個体の頭数。
 *  - 年度末所有数: acquired_on が年度末（3/31）までにある確定済み個体の頭数。
 *    現行データモデルには譲渡・死亡による所有の終了が無いため、これらは近似値（実際の所有数とは異なり得る）。
 *
 *  承認ゲート（最重要）:
 *  - 定期報告を「提出済み(submitted)」にする行為は外部へ影響する確定操作であり、人間の承認が必須。
 *  - Report エージェントが submitted にできる唯一の経路は finalizeSubmission() で、
 *    そこへは grantApproval() が発行した Approval でしか入れない。
 *      requestSubmission(summary)  → 確認画面に出す内容（digest）を作る。この時点では何も確定しない。
 *      grantApproval(request, 人間の明示確認) → 確認チェック済み & 画面で見た digest と一致する場合のみ Approval を発行。
 *      finalizeSubmission(deps, { approval }) → Approval が無い／偽造／集計内容が承認後に変わった場合は拒否。
 *  - Approval は型（ブランド）と実行時（発行済み WeakSet）の両方で偽造を防ぐ。
 *  - 失敗の既定は保守的: 承認が無ければ送らない。確認画面の後で集計が変わっていたら承認は無効。
 */
import { createHash } from "node:crypto";
import { CARE_CATEGORY_LABEL, SPECIES, SPECIES_LABEL } from "../types";
import type { AnimalRow, CareRecordRow, Species } from "../types";
import { addYears, daysBetween } from "../dates";
import { csvCell, toCsv } from "../csv";
import type { CsvCell } from "../csv";
import { stableStringify } from "./audit";
import type { AuditAgent } from "./audit";

// ---------------------------------------------------------------- 年度・期限

/** 年度 N = N-04-01 〜 (N+1)-03-31 */
export function fiscalYearRange(fiscalYear: number): { from: string; to: string } {
  return { from: `${fiscalYear}-04-01`, to: `${fiscalYear + 1}-03-31` };
}

export function fiscalYearOf(date: string): number {
  const [y, m] = date.split("-").map(Number);
  return m >= 4 ? y : y - 1;
}

export interface ReportDeadline {
  deadline: string; // 次の 5月30日
  daysLeft: number;
  /** この期限で報告する年度（前年度分） */
  fiscalYear: number;
}

/** 今日以降で最も近い 5月30日（当日含む）と、その期限で報告すべき年度 */
export function nextReportDeadline(today: string): ReportDeadline {
  const year = Number(today.slice(0, 4));
  const thisYear = `${year}-05-30`;
  const deadline = today <= thisYear ? thisYear : `${year + 1}-05-30`;
  return { deadline, daysLeft: daysBetween(today, deadline), fiscalYear: Number(deadline.slice(0, 4)) - 1 };
}

// ---------------------------------------------------------------- 集計

type CareForReport = Pick<
  CareRecordRow,
  "record_date" | "record_type" | "animal_id" | "animal_name" | "animal_species" | "status"
>;
/** acquired_on / status は様式第11の2の年度当初・年度末所有数に使う（status 未指定の個体は所有数に数えない） */
type AnimalForReport = Pick<AnimalRow, "id" | "species"> & Partial<Pick<AnimalRow, "acquired_on" | "status">>;

export interface MonthlyReportRow {
  /** 'YYYY-MM' */
  month: string;
  /** 「4月」など */
  label: string;
  newCount: number;
  soldCount: number;
  deathCount: number;
}

/** 様式第11の2（動物販売業者等定期報告届出書）の項目 */
export interface Form11_2 {
  /** ① 年度当初所有数 */
  openingCount: number;
  /** ②③ 月別（4月〜翌3月） */
  months: MonthlyReportRow[];
  /** ④ 年度末所有数 */
  closingCount: number;
  deathNote: string;
  approximationNote: string;
}

export const DEATH_NOTE = "死亡数は、記録の種別に「死亡」がないため0としています（今後の課題）";
export const APPROXIMATION_NOTE =
  "年度当初と年度末の所有数は、個体台帳の入手日がそれぞれの日以前にある、確定済み個体の頭数から求めた近似値です（譲渡や死亡で所有が終わった分は反映されません）";

export interface ReportRow {
  category: string;
  species: Species;
  speciesLabel: string;
  headCount: number;
  transactionCount: number;
}

export interface ReportSummary {
  fiscalYear: number;
  period: { from: string; to: string };
  rows: ReportRow[];
  totals: { headCount: number; transactionCount: number };
  /** 様式第11の2 の月別内訳 */
  form11_2: Form11_2;
  /** 期間内にあるが下書きのため集計に含めていない記録の件数 */
  draftCount: number;
}

const CATEGORY_ORDER = [...new Set(Object.values(CARE_CATEGORY_LABEL))];

export function summarizeReport(fiscalYear: number, records: CareForReport[], animals: AnimalForReport[]): ReportSummary {
  const period = fiscalYearRange(fiscalYear);
  const speciesById = new Map(animals.map((a) => [a.id, a.species]));
  const inPeriod = records.filter((r) => r.record_date && r.record_date >= period.from && r.record_date <= period.to);

  const cells = new Map<string, { category: string; species: Species; heads: Set<string>; tx: number }>();
  const allHeads = new Set<string>();
  let draftCount = 0;
  let transactions = 0;
  const monthKeys = fiscalMonths(fiscalYear);
  const monthly = new Map(monthKeys.map((m) => [m.month, { newHeads: new Set<string>(), soldHeads: new Set<string>() }]));

  for (const r of inPeriod) {
    if (r.status !== "confirmed") {
      draftCount++;
      continue;
    }
    if (!r.record_type) continue;
    const species = (r.animal_id ? speciesById.get(r.animal_id) : r.animal_species) ?? null;
    if (!species) continue; // 種を特定できない記録は確定できない設計だが、念のため集計から外す
    const headKey = r.animal_id ? `id:${r.animal_id}` : `name:${(r.animal_name ?? "").normalize("NFKC").trim()}:${species}`;
    const category = CARE_CATEGORY_LABEL[r.record_type];
    const key = `${category}|${species}`;
    const cell = cells.get(key) ?? { category, species, heads: new Set<string>(), tx: 0 };
    cell.heads.add(headKey);
    cell.tx++;
    cells.set(key, cell);
    allHeads.add(headKey);
    transactions++;
    const m = monthly.get((r.record_date as string).slice(0, 7));
    if (m && r.record_type === "acquisition") m.newHeads.add(headKey);
    if (m && (r.record_type === "sale" || r.record_type === "rental")) m.soldHeads.add(headKey);
  }

  const rows: ReportRow[] = [...cells.values()]
    .map((c) => ({
      category: c.category,
      species: c.species,
      speciesLabel: SPECIES_LABEL[c.species],
      headCount: c.heads.size,
      transactionCount: c.tx,
    }))
    .sort(
      (a, b) =>
        CATEGORY_ORDER.indexOf(a.category) - CATEGORY_ORDER.indexOf(b.category) ||
        SPECIES.indexOf(a.species) - SPECIES.indexOf(b.species),
    );

  const owned = (until: string) => animals.filter((a) => a.status === "confirmed" && a.acquired_on && a.acquired_on <= until).length;
  const form11_2: Form11_2 = {
    openingCount: owned(`${fiscalYear}-03-31`),
    months: monthKeys.map((m) => ({
      ...m,
      newCount: monthly.get(m.month)!.newHeads.size,
      soldCount: monthly.get(m.month)!.soldHeads.size,
      deathCount: 0,
    })),
    closingCount: owned(period.to),
    deathNote: DEATH_NOTE,
    approximationNote: APPROXIMATION_NOTE,
  };

  return { fiscalYear, period, rows, totals: { headCount: allHeads.size, transactionCount: transactions }, form11_2, draftCount };
}

/** 年度の月（4月〜翌3月） */
function fiscalMonths(fiscalYear: number): { month: string; label: string }[] {
  return Array.from({ length: 12 }, (_, i) => {
    const m = ((3 + i) % 12) + 1;
    const y = m >= 4 ? fiscalYear : fiscalYear + 1;
    return { month: `${y}-${String(m).padStart(2, "0")}`, label: `${m}月` };
  });
}

/** 承認対象の内容を一意に表す digest。draftCount も含める（下書きが確定/増減したら承認は無効になる） */
export function digestSummary(summary: ReportSummary): string {
  return createHash("sha256").update(stableStringify(summary)).digest("hex");
}

export function summaryToCsv(summary: ReportSummary): string {
  const header = ["年度", "期間", "区分", "種", "頭数", "取引件数"];
  const period = `${summary.period.from}〜${summary.period.to}`;
  const rows = summary.rows.map((r) => [summary.fiscalYear, period, r.category, r.speciesLabel, r.headCount, r.transactionCount]);
  rows.push([summary.fiscalYear, period, "合計", "", summary.totals.headCount, summary.totals.transactionCount]);
  const f = summary.form11_2;
  const section: CsvCell[][] = [
    [],
    ["様式第11の2（動物販売業者等定期報告届出書）の集計"],
    ["項目", "月", "頭数"],
    ["年度当初所有数", "", f.openingCount],
    ...f.months.map((m) => ["新規所有数", m.label, m.newCount]),
    ...f.months.map((m) => ["販売等数", m.label, m.soldCount]),
    ...f.months.map((m) => ["死亡数", m.label, m.deathCount]),
    ["年度末所有数", "", f.closingCount],
    [`注記: ${f.deathNote}`],
    [`注記: ${f.approximationNote}`],
  ];
  return `${toCsv(header, rows).trimEnd()}\r\n${section.map((r) => r.map(csvCell).join(",")).join("\r\n")}\r\n`;
}

/** 報告期限の翌日など、年度の翌年 5/30 */
export function reportDeadlineOf(fiscalYear: number): string {
  return addYears(`${fiscalYear}-05-30`, 1);
}

// ---------------------------------------------------------------- 承認ゲート

export class ApprovalRequiredError extends Error {
  constructor(message = "定期報告を提出済みにするには、確認画面で内容を確認し、承認してください") {
    super(message);
    this.name = "ApprovalRequiredError";
  }
}

/** 確認画面に出す内容。これ自体には確定する力が無い */
export interface SubmissionRequest {
  readonly fiscalYear: number;
  readonly digest: string;
  readonly draftCount: number;
}

declare const approvalBrand: unique symbol;
/** 人間の承認の証跡。grantApproval() 以外では作れない */
export interface Approval {
  readonly [approvalBrand]: true;
  readonly fiscalYear: number;
  readonly digest: string;
  readonly approvedBy: string;
  readonly approvedAt: string;
}

const issuedApprovals = new WeakSet<object>();

export function requestSubmission(summary: ReportSummary): SubmissionRequest {
  return Object.freeze({ fiscalYear: summary.fiscalYear, digest: digestSummary(summary), draftCount: summary.draftCount });
}

export interface HumanConfirmation {
  /** 「内容を確認し、提出済みにすることを承認します」のチェック */
  acknowledged: boolean;
  /** 人間が確認画面で見た集計の digest（画面の hidden 値） */
  shownDigest: string;
  /** 下書きが残っている場合に「下書きを除いた集計で良い」と明示したか */
  acknowledgedDrafts?: boolean;
  approvedBy: string;
}

export function grantApproval(request: SubmissionRequest, confirmation: HumanConfirmation, now: () => Date = () => new Date()): Approval {
  if (confirmation.acknowledged !== true) throw new ApprovalRequiredError();
  if (!confirmation.approvedBy) throw new ApprovalRequiredError("承認したユーザーを確認できませんでした");
  if (confirmation.shownDigest !== request.digest) {
    throw new ApprovalRequiredError("確認画面を表示したあとに集計内容が変わりました。もう一度内容をご確認ください");
  }
  if (request.draftCount > 0 && confirmation.acknowledgedDrafts !== true) {
    throw new ApprovalRequiredError("集計に含まれていない下書きの記録があります。内容をご確認のうえ、下書きを除いた集計であることを承認してください");
  }
  const approval = Object.freeze({
    fiscalYear: request.fiscalYear,
    digest: request.digest,
    approvedBy: confirmation.approvedBy,
    approvedAt: now().toISOString(),
  }) as Approval;
  issuedApprovals.add(approval);
  return approval;
}

/** 'submitted' への遷移をストアへ依頼する唯一の窓口。ストアは finalizeSubmission 以外から呼ばないこと */
export interface ReportStore {
  submitConfirmed(input: { businessId: string; fiscalYear: number; summary: ReportSummary; digest: string }): Promise<void>;
}

export interface FinalizeDeps {
  store: ReportStore;
  audit: AuditAgent;
}

export async function finalizeSubmission(
  deps: FinalizeDeps,
  args: { businessId: string; summary: ReportSummary; approval: Approval | undefined | null },
): Promise<void> {
  const { approval, summary } = args;
  // 1. 承認が無い／grantApproval が発行したものでない（偽造）→ 拒否
  if (!approval || typeof approval !== "object" || !issuedApprovals.has(approval)) throw new ApprovalRequiredError();
  // 2. 承認後に集計が変わっていないこと（承認は「あの内容」に対するもの）
  const digest = digestSummary(summary);
  if (approval.digest !== digest || approval.fiscalYear !== summary.fiscalYear) {
    throw new ApprovalRequiredError("承認した内容と現在の集計が一致しません。もう一度内容をご確認ください");
  }
  await deps.store.submitConfirmed({ businessId: args.businessId, fiscalYear: summary.fiscalYear, summary, digest });
  await deps.audit.record({
    businessId: args.businessId,
    actorId: approval.approvedBy,
    action: "confirm",
    entityType: "report_submission",
    entityId: String(summary.fiscalYear),
    payload: { digest, fiscalYear: summary.fiscalYear, approvedAt: approval.approvedAt, totals: summary.totals, form11_2: summary.form11_2 },
  });
}
