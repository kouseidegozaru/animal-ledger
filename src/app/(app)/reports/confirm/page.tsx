import { requireOwner } from "@/lib/ledger/context";
import { loadReportSummary, loadSubmission, parseYear } from "@/lib/ledger/queries";
import { digestSummary, nextReportDeadline } from "@/lib/agents/report";
import { todayJst } from "@/lib/dates";
import { PageHeader } from "@/components/ui";
import SummaryTable from "../SummaryTable";
import { TrackedForm } from "@/components/Tracked";
import { submitReport } from "../actions";

export default async function ConfirmReportPage({ searchParams }: { searchParams: Promise<{ year?: string; error?: string }> }) {
  const ctx = await requireOwner("report:submit", "/reports");
  const sp = await searchParams;
  const year = parseYear(sp.year, nextReportDeadline(todayJst()).fiscalYear);
  const [summary, submission] = await Promise.all([loadReportSummary(ctx, year), loadSubmission(ctx, year)]);
  const already = submission?.status === "submitted";
  return (
    <>
      <PageHeader title={`${year}年度 定期報告の提出済み化（確認）`} desc="承認ゲート: 内容を確認し、明示的に承認した場合のみ「提出済み」になります。" />
      {sp.error && <div className="notice danger">{sp.error}</div>}
      <div className="card">
        <h2>承認する集計内容</h2>
        <SummaryTable summary={summary} />
        <p className="hash">内容ID: {digestSummary(summary)}</p>
      </div>
      {already ? (
        <div className="notice ok">この年度は既に提出済みです（変更できません）。</div>
      ) : (
        <TrackedForm action={submitReport} className="card danger" track={{ name: "report_submitted" }}>
          <h2>⚠ 提出済みにすると元に戻せません</h2>
          <input type="hidden" name="year" value={year} />
          <input type="hidden" name="digest" value={digestSummary(summary)} />
          {summary.draftCount > 0 && (
            <p>
              <label><input type="checkbox" name="acknowledged_drafts" /> 集計に含まれていない下書き{summary.draftCount}件があることを理解しています</label>
            </p>
          )}
          <p>
            <label><input type="checkbox" name="acknowledged" /> 上記の集計内容を確認し、{year}年度の定期報告を「提出済み」にすることを承認します</label>
          </p>
          <div className="actions">
            <button className="btn danger" type="submit">承認して提出済みにする</button>
            <a className="btn secondary" href={`/reports?year=${year}`}>戻る</a>
          </div>
        </TrackedForm>
      )}
    </>
  );
}
