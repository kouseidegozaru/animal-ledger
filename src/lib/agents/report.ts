/**
 * Report（定期報告）エージェント
 *
 * Contract:
 *  - 責任: 年度（4/1〜翌3/31）の取引・保管記録を「区分 × 種」で集計し、CSV を作る。期限（毎年5月30日）までの日数を出す。
 *  - 入力: 確定済みの care_records（下書きは集計に含めず、件数だけ報告する）。
 *  - 出力: ReportSummary（頭数・取引件数）と、その内容の digest（sha256）。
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
import { toCsv } from "../csv";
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
type AnimalForReport = Pick<AnimalRow, "id" | "species">;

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

  return { fiscalYear, period, rows, totals: { headCount: allHeads.size, transactionCount: transactions }, draftCount };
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
  return toCsv(header, rows);
}

/** 報告期限の翌日など、年度の翌年 5/30 */
export function reportDeadlineOf(fiscalYear: number): string {
  return addYears(`${fiscalYear}-05-30`, 1);
}

// ---------------------------------------------------------------- 承認ゲート

export class ApprovalRequiredError extends Error {
  constructor(message = "定期報告の提出済み化には、確認画面での明示的な承認が必要です") {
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
  if (!confirmation.approvedBy) throw new ApprovalRequiredError("承認者が特定できません");
  if (confirmation.shownDigest !== request.digest) {
    throw new ApprovalRequiredError("確認画面を表示した後に集計内容が変わりました。もう一度内容を確認してください");
  }
  if (request.draftCount > 0 && confirmation.acknowledgedDrafts !== true) {
    throw new ApprovalRequiredError("集計に含まれていない下書きの記録があります。内容を確認し、そのことを承認してください");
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
    throw new ApprovalRequiredError("承認された内容と現在の集計が一致しません");
  }
  await deps.store.submitConfirmed({ businessId: args.businessId, fiscalYear: summary.fiscalYear, summary, digest });
  await deps.audit.record({
    businessId: args.businessId,
    actorId: approval.approvedBy,
    action: "confirm",
    entityType: "report_submission",
    entityId: String(summary.fiscalYear),
    payload: { digest, fiscalYear: summary.fiscalYear, approvedAt: approval.approvedAt, totals: summary.totals },
  });
}
