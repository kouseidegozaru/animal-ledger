import type { ReportSummary } from "@/lib/agents/report";

export default function SummaryTable({ summary }: { summary: ReportSummary }) {
  return (
    <div className="table-wrap">
      <table>
        <thead><tr><th>区分</th><th>種</th><th className="num">頭数</th><th className="num">取引件数</th></tr></thead>
        <tbody>
          {summary.rows.length === 0 && <tr><td colSpan={4} className="muted">この年度の確定済み記録はありません。</td></tr>}
          {summary.rows.map((r) => (
            <tr key={`${r.category}-${r.species}`}><td>{r.category}</td><td>{r.speciesLabel}</td><td className="num">{r.headCount}</td><td className="num">{r.transactionCount}</td></tr>
          ))}
          <tr><th>合計</th><th /><th className="num">{summary.totals.headCount}</th><th className="num">{summary.totals.transactionCount}</th></tr>
        </tbody>
      </table>
    </div>
  );
}
