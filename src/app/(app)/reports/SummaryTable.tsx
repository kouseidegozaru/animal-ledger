import type { ReportSummary } from "@/lib/agents/report";

export default function SummaryTable({ summary }: { summary: ReportSummary }) {
  const f = summary.form11_2;
  const sum = (k: "newCount" | "soldCount" | "deathCount") => f.months.reduce((n, m) => n + m[k], 0);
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

      <h3 style={{ marginTop: "1.5rem" }}>様式第11の2（動物販売業者等定期報告届出書）月別内訳</h3>
      <table>
        <thead><tr><th>月</th><th className="num">新規所有数</th><th className="num">販売等数</th><th className="num">死亡数</th></tr></thead>
        <tbody>
          <tr><th>年度当初所有数</th><td className="num" colSpan={3}>{f.openingCount}</td></tr>
          {f.months.map((m) => (
            <tr key={m.month}><td>{m.label}</td><td className="num">{m.newCount}</td><td className="num">{m.soldCount}</td><td className="num">{m.deathCount}</td></tr>
          ))}
          <tr><th>合計</th><th className="num">{sum("newCount")}</th><th className="num">{sum("soldCount")}</th><th className="num">{sum("deathCount")}</th></tr>
          <tr><th>年度末所有数</th><td className="num" colSpan={3}>{f.closingCount}</td></tr>
        </tbody>
      </table>
      <p className="muted">
        新規所有数は譲受の確定記録の頭数、販売等数は販売・貸出しの確定記録の頭数です（どちらも個体単位で数えます）。{f.deathNote}。<br />
        {f.approximationNote}。
      </p>
    </div>
  );
}
