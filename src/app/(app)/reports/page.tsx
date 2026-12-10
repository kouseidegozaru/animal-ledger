import { requireLedger } from "@/lib/ledger/context";
import { loadReportSummary, loadSubmission, parseYear } from "@/lib/ledger/queries";
import { nextReportDeadline } from "@/lib/agents/report";
import { todayJst } from "@/lib/dates";
import { can } from "@/lib/permissions";
import { LinkButton, PageHeader } from "@/components/ui";
import SummaryTable from "./SummaryTable";

export default async function ReportsPage({ searchParams }: { searchParams: Promise<{ year?: string; submitted?: string; error?: string }> }) {
  const ctx = await requireLedger();
  const sp = await searchParams;
  const deadline = nextReportDeadline(todayJst());
  const year = parseYear(sp.year, deadline.fiscalYear);
  const [summary, submission] = await Promise.all([loadReportSummary(ctx, year), loadSubmission(ctx, year)]);
  const years = Array.from({ length: 6 }, (_, i) => deadline.fiscalYear + 1 - i);
  return (
    <>
      <PageHeader title="定期報告集計" desc="年度（4/1〜翌3/31）の確定済み記録から、区分・種ごとの頭数と取引件数を集計します。" />
      <form className="card actions" method="get">
        <label htmlFor="year"><strong>年度</strong></label>
        <select id="year" name="year" defaultValue={String(year)} style={{ width: "auto" }}>
          {years.map((y) => <option key={y} value={y}>{y}年度（{y}/4/1〜{y + 1}/3/31）</option>)}
        </select>
        <button className="btn secondary" type="submit">表示</button>
      </form>
      {sp.error && <div className="notice danger">{sp.error}</div>}
      {sp.submitted && <div className="notice ok">{year}年度の定期報告を「提出済み」にしました（監査ログに記録済み）。</div>}
      <div className="card">
        <h2>{year}年度の集計</h2>
        {summary.draftCount > 0 && (
          <div className="notice warn">この年度に<strong>下書き{summary.draftCount}件</strong>があります。下書きは集計に含まれません。「取引・保管」で不足している項目を入力してください。</div>
        )}
        <SummaryTable summary={summary} />
        <div className="actions" style={{ marginTop: "1rem" }}>
          <a className="btn secondary" href={`/reports/csv?year=${year}`}>CSV を出力</a>
          {submission?.status === "submitted" ? (
            <span className="badge ok">提出済み {submission.confirmed_at?.slice(0, 10)}</span>
          ) : can(ctx.role, "report:submit") ? (
            <LinkButton href={`/reports/confirm?year=${year}`}>提出済みにする（確認画面へ）</LinkButton>
          ) : (
            <span className="muted">「提出済み」にする操作は、責任者（owner）だけが行えます。</span>
          )}
        </div>
        <p className="muted">この画面でできるのは集計までです。自治体への報告は、各自治体が指定する方法で行ってください。期限は毎年5月30日です（最新の内容は自治体・環境省の案内でご確認ください）。</p>
      </div>
    </>
  );
}
