import { describe, expect, it, vi } from "vitest";
import {
  ApprovalRequiredError,
  digestSummary,
  finalizeSubmission,
  fiscalYearOf,
  fiscalYearRange,
  grantApproval,
  nextReportDeadline,
  requestSubmission,
  summarizeReport,
  summaryToCsv,
} from "./report";
import type { Approval, ReportStore } from "./report";
import { AuditAgent } from "./audit";
import type { AuditEntry, AuditStore } from "./audit";

const animals = [
  { id: "a1", species: "dog" as const },
  { id: "a2", species: "cat" as const },
];
type Rec = Parameters<typeof summarizeReport>[1][number];
const rec = (o: Partial<Rec>): Rec => ({
  record_date: "2026-04-10", record_type: "sale", animal_id: null, animal_name: null, animal_species: null, status: "confirmed", ...o,
});
const records: Rec[] = [
  rec({ animal_id: "a1", record_type: "sale" }),
  rec({ animal_id: "a1", record_type: "boarding_start", record_date: "2026-05-01" }),
  rec({ animal_id: "a1", record_type: "boarding_end", record_date: "2026-05-03" }),
  rec({ animal_id: "a2", record_type: "sale", record_date: "2027-03-31" }),
  rec({ animal_name: "ハム", animal_species: "other_mammal", record_type: "boarding_start", record_date: "2026-06-01" }),
  rec({ animal_id: "a2", record_date: "2026-03-31" }), // 前年度
  rec({ animal_id: "a2", record_date: "2027-04-01" }), // 翌年度
  rec({ animal_id: "a2", status: "draft" }), // 下書きは集計外
];

function memoryAudit() {
  const entries: AuditEntry[] = [];
  const store: AuditStore = {
    latestHash: async () => entries.at(-1)?.entry_hash ?? null,
    append: async (e) => (entries.push(e), { conflict: false }),
  };
  return { entries, audit: new AuditAgent(store) };
}
function fakeStore() {
  const submitConfirmed = vi.fn(async () => {});
  return { store: { submitConfirmed } satisfies ReportStore, submitConfirmed };
}

describe("Report: 年度・期限", () => {
  it("年度は 4/1〜翌3/31", () => {
    expect(fiscalYearRange(2026)).toEqual({ from: "2026-04-01", to: "2027-03-31" });
    expect(fiscalYearOf("2027-03-31")).toBe(2026);
    expect(fiscalYearOf("2026-04-01")).toBe(2026);
  });
  it("5月30日までの日数と報告対象年度", () => {
    expect(nextReportDeadline("2026-05-20")).toEqual({ deadline: "2026-05-30", daysLeft: 10, fiscalYear: 2025 });
    expect(nextReportDeadline("2026-05-30").daysLeft).toBe(0);
    expect(nextReportDeadline("2026-12-10")).toEqual({ deadline: "2027-05-30", daysLeft: 171, fiscalYear: 2026 });
  });
});

describe("Report: 集計", () => {
  const s = summarizeReport(2026, records, animals);
  const row = (c: string, sp: string) => s.rows.find((r) => r.category === c && r.species === sp);
  it("区分×種ごとに頭数（重複なし）と取引件数を数える", () => {
    expect(row("販売", "dog")).toMatchObject({ headCount: 1, transactionCount: 1 });
    expect(row("販売", "cat")).toMatchObject({ headCount: 1, transactionCount: 1 });
    expect(row("保管", "dog")).toMatchObject({ headCount: 1, transactionCount: 2 }); // 開始+終了
    expect(row("保管", "other_mammal")).toMatchObject({ headCount: 1, transactionCount: 1 });
  });
  it("年度外と下書きは含めず、下書き件数を報告する", () => {
    expect(s.totals.transactionCount).toBe(5);
    expect(s.draftCount).toBe(1);
  });
  it("CSV は BOM 付きで合計行を含む", () => {
    const csv = summaryToCsv(s);
    expect(csv.startsWith("﻿年度,期間,区分,種,頭数,取引件数")).toBe(true);
    expect(csv).toContain("2026,2026-04-01〜2027-03-31,合計,,3,5");
  });
  it("digest は内容が変わると変わる", () => {
    expect(digestSummary(s)).toBe(digestSummary(summarizeReport(2026, records, animals)));
    expect(digestSummary(s)).not.toBe(digestSummary(summarizeReport(2026, records.slice(1), animals)));
  });
});

describe("Report: 承認ゲート（承認なしでは提出済みにできない）", () => {
  const clean = summarizeReport(2026, records.filter((r) => r.status === "confirmed"), animals);
  const human = (summary: typeof clean) => ({ acknowledged: true, shownDigest: digestSummary(summary), approvedBy: "user-1" });

  it("承認（approval）なしの確定は拒否され、ストアは呼ばれない", async () => {
    const { store, submitConfirmed } = fakeStore();
    const { audit, entries } = memoryAudit();
    await expect(finalizeSubmission({ store, audit }, { businessId: "b", summary: clean, approval: undefined })).rejects.toBeInstanceOf(ApprovalRequiredError);
    expect(submitConfirmed).not.toHaveBeenCalled();
    expect(entries).toHaveLength(0);
  });
  it("確認チェックが無ければ承認は発行されない", () => {
    expect(() => grantApproval(requestSubmission(clean), { ...human(clean), acknowledged: false })).toThrow(ApprovalRequiredError);
  });
  it("承認オブジェクトの偽造（リテラル）は拒否される", async () => {
    const { store, submitConfirmed } = fakeStore();
    const { audit } = memoryAudit();
    const forged = { fiscalYear: 2026, digest: digestSummary(clean), approvedBy: "x", approvedAt: new Date().toISOString() } as unknown as Approval;
    await expect(finalizeSubmission({ store, audit }, { businessId: "b", summary: clean, approval: forged })).rejects.toBeInstanceOf(ApprovalRequiredError);
    expect(submitConfirmed).not.toHaveBeenCalled();
  });
  it("確認画面で見た内容と digest が違えば承認は発行されない", () => {
    expect(() => grantApproval(requestSubmission(clean), { ...human(clean), shownDigest: "0".repeat(64) })).toThrow(ApprovalRequiredError);
  });
  it("承認後に集計が変わったら確定できない", async () => {
    const { store, submitConfirmed } = fakeStore();
    const { audit } = memoryAudit();
    const approval = grantApproval(requestSubmission(clean), human(clean));
    const changed = summarizeReport(2026, [...records.filter((r) => r.status === "confirmed"), rec({ animal_id: "a1" })], animals);
    await expect(finalizeSubmission({ store, audit }, { businessId: "b", summary: changed, approval })).rejects.toBeInstanceOf(ApprovalRequiredError);
    expect(submitConfirmed).not.toHaveBeenCalled();
  });
  it("下書きが残っている場合は、それを承知した承認が必要", () => {
    const withDraft = summarizeReport(2026, records, animals);
    expect(() => grantApproval(requestSubmission(withDraft), human(withDraft))).toThrow(ApprovalRequiredError);
    expect(() => grantApproval(requestSubmission(withDraft), { ...human(withDraft), acknowledgedDrafts: true })).not.toThrow();
  });
  it("正規の承認では1回だけ確定し、監査ログ(confirm)が連鎖付きで残る", async () => {
    const { store, submitConfirmed } = fakeStore();
    const { audit, entries } = memoryAudit();
    const approval = grantApproval(requestSubmission(clean), human(clean));
    await finalizeSubmission({ store, audit }, { businessId: "b", summary: clean, approval });
    expect(submitConfirmed).toHaveBeenCalledTimes(1);
    expect(submitConfirmed).toHaveBeenCalledWith(expect.objectContaining({ businessId: "b", fiscalYear: 2026, digest: digestSummary(clean) }));
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({ action: "confirm", entity_type: "report_submission", actor_id: "user-1" });
  });
});
