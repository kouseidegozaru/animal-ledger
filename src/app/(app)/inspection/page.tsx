import { requireLedger } from "@/lib/ledger/context";
import { buildTables, loadInspectionData, parsePeriod } from "@/lib/ledger/inspection";
import { todayJst } from "@/lib/dates";
import { PageHeader, fmt } from "@/components/ui";
import PrintButton from "@/components/PrintButton";

export default async function InspectionPage({ searchParams }: { searchParams: Promise<{ from?: string; to?: string }> }) {
  const ctx = await requireLedger();
  const sp = await searchParams;
  const { from, to } = parsePeriod(sp.from, sp.to, todayJst());
  const data = await loadInspectionData(ctx, from, to);
  const tables = buildTables(data);
  const q = `from=${from}&to=${to}`;
  const b = ctx.business;
  return (
    <>
      <PageHeader title="立入出力" desc="立入検査のときに見せるための一括出力です。期間を指定して、CSV 出力や印刷ができます。">
        <PrintButton />
      </PageHeader>
      <form className="card actions no-print" method="get">
        <label htmlFor="from"><strong>期間</strong></label>
        <input id="from" name="from" type="date" defaultValue={from} style={{ width: "auto" }} />
        <span>〜</span>
        <input id="to" name="to" type="date" defaultValue={to} style={{ width: "auto" }} />
        <button className="btn secondary" type="submit">表示</button>
      </form>
      <div className="card actions no-print">
        <a className="btn" href={`/inspection/csv?${q}`}>全台帳を CSV で一括出力</a>
        {tables.map((t) => (
          <a key={t.key} className="btn secondary" href={`/inspection/csv?${q}&ledger=${t.key}`}>{t.title}</a>
        ))}
      </div>

      <div className="card">
        <h2 className="print-only">動物取扱業 記録台帳 一括出力</h2>
        <p>
          <strong>{b.name}</strong>　登録番号: {fmt(b.registration_number)}　動物取扱責任者: {fmt(b.handler_name)}<br />
          対象期間: {from} 〜 {to}　／　出力日: {todayJst()}
        </p>
      </div>
      {tables.map((t) => (
        <div key={t.key} className="card table-wrap">
          <h2>{t.title}（{t.rows.length}件）</h2>
          <table>
            <thead><tr>{t.header.map((h) => <th key={h}>{h}</th>)}</tr></thead>
            <tbody>
              {t.rows.length === 0 && <tr><td colSpan={t.header.length} className="muted">該当する記録はありません。</td></tr>}
              {t.rows.map((r, i) => (
                <tr key={i}>
                  {r.map((c, j) => (
                    <td key={j} className={t.key === "audit" && j === 5 ? "hash" : undefined}>
                      {typeof c === "boolean" ? (c ? "○" : "×") : fmt(c as string | number | null | undefined)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ))}
    </>
  );
}
