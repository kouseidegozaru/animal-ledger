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

describe("Report: 様式第11の2 月別内訳", () => {
  const ani = [
    { id: "a1", species: "dog" as const, acquired_on: "2025-01-10", status: "confirmed" as const },
    { id: "a2", species: "cat" as const, acquired_on: "2026-03-31", status: "confirmed" as const }, // 年度当初に含む
    { id: "a3", species: "dog" as const, acquired_on: "2026-04-01", status: "confirmed" as const }, // 年度中の入手
    { id: "a4", species: "dog" as const, acquired_on: "2027-03-31", status: "confirmed" as const }, // 年度末に含む
    { id: "a5", species: "dog" as const, acquired_on: "2027-04-01", status: "confirmed" as const }, // 翌年度
    { id: "a6", species: "dog" as const, acquired_on: "2025-01-01", status: "draft" as const }, // 下書きは数えない
    { id: "a7", species: "cat" as const, acquired_on: null, status: "confirmed" as const },
  ];
  const recs: Rec[] = [
    rec({ animal_id: "a3", record_type: "acquisition", record_date: "2026-04-01" }),
    rec({ animal_id: "a3", record_type: "acquisition", record_date: "2026-04-20" }), // 同月同個体は1頭
    rec({ animal_id: "a4", record_type: "acquisition", record_date: "2027-03-31" }),
    rec({ animal_id: "a1", record_type: "sale", record_date: "2026-05-10" }),
    rec({ animal_id: "a2", record_type: "rental", record_date: "2026-05-11" }),
    rec({ animal_id: "a1", record_type: "sale", record_date: "2026-05-30" }), // 同月同個体は1頭
    rec({ animal_id: "a1", record_type: "boarding_start", record_date: "2026-06-01" }), // 保管は対象外
    rec({ animal_id: "a1", record_type: "sale", record_date: "2026-07-01", status: "draft" }), // 下書きは対象外
    rec({ animal_id: "a1", record_type: "sale", record_date: "2027-04-01" }), // 年度外
  ];
  const f = summarizeReport(2026, recs, ani).form11_2;
  const month = (m: string) => f.months.find((x) => x.month === m)!;

  it("4月〜翌3月の12か月が並ぶ", () => {
    expect(f.months.map((m) => m.label)).toEqual(["4月", "5月", "6月", "7月", "8月", "9月", "10月", "11月", "12月", "1月", "2月", "3月"]);
    expect(f.months[0].month).toBe("2026-04");
    expect(f.months[11].month).toBe("2027-03");
  });
  it("新規所有数は譲受の確定記録の頭数（個体単位）", () => {
    expect(month("2026-04").newCount).toBe(1);
    expect(month("2027-03").newCount).toBe(1);
    expect(month("2026-05").newCount).toBe(0);
  });
  it("販売等数は販売・貸出しの頭数（保管・下書き・年度外は含めない）", () => {
    expect(month("2026-05").soldCount).toBe(2);
    expect(month("2026-06").soldCount).toBe(0);
    expect(month("2026-07").soldCount).toBe(0);
  });
  it("死亡数は未対応のため常に 0 で、注記がある", () => {
    expect(f.months.every((m) => m.deathCount === 0)).toBe(true);
    expect(f.deathNote).toContain("今後の課題");
  });
  it("年度当初＝3/31までに入手した確定個体、年度末＝翌3/31までに入手した確定個体", () => {
    expect(f.openingCount).toBe(2); // a1, a2
    expect(f.closingCount).toBe(4); // a1, a2, a3, a4
  });
  it("CSV に様式第11の2セクション（年度当初／月別新規／月別販売等／月別死亡／年度末）を含む", () => {
    const csv = summaryToCsv(summarizeReport(2026, recs, ani));
    expect(csv).toContain("様式第11の2");
    expect(csv).toContain("年度当初所有数,,2");
    expect(csv).toContain("新規所有数,4月,1");
    expect(csv).toContain("販売等数,5月,2");
    expect(csv).toContain("死亡数,3月,0");
    expect(csv).toContain("年度末所有数,,4");
    expect(csv).toContain("死亡数は、記録の種別に「死亡」がないため0としています（今後の課題）");
  });
  it("digest（承認ゲート）に月別内訳が含まれ、変わると digest も変わる", () => {
    const d1 = digestSummary(summarizeReport(2026, recs, ani));
    const d2 = digestSummary(summarizeReport(2026, recs.filter((r) => r.record_type !== "acquisition"), ani));
    expect(d1).not.toBe(d2);
    // 個体台帳の入手日が変わって年度末所有数が変わっても digest が変わる
    expect(d1).not.toBe(digestSummary(summarizeReport(2026, recs, ani.slice(0, 3))));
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
