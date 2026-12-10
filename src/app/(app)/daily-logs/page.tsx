import { requireLedger } from "@/lib/ledger/context";
import type { DailyLogRow } from "@/lib/types";
import { Field, IssueList, PageHeader, SavedNotice, StatusBadge, fmt } from "@/components/ui";
import { todayJst } from "@/lib/dates";
import { TrackedForm } from "@/components/Tracked";
import { saveDailyLog } from "./actions";

const mark = (b: boolean) => (b ? <span className="badge ok">済</span> : <span className="badge warn">未</span>);

export default async function DailyLogsPage({ searchParams }: { searchParams: Promise<{ saved?: string; error?: string }> }) {
  const { supabase, business } = await requireLedger();
  const { saved, error } = await searchParams;
  const { data } = await supabase.from("daily_logs").select("*").eq("business_id", business.id)
    .order("log_date", { ascending: false, nullsFirst: true }).order("created_at", { ascending: false }).limit(200);
  const logs = (data ?? []) as DailyLogRow[];
  return (
    <>
      <PageHeader title="日次記録" desc="清掃・消毒・巡回確認を記録します。5年保存。" />
      <SavedNotice saved={saved} error={error} />
      <div className="notice no-print">記録台帳の清掃は<strong>1日1回以上</strong>が基準です（巡回確認も1日1回以上）。最終確認は自治体・環境省の最新案内で行ってください。</div>
      <TrackedForm action={saveDailyLog} className="card stack" track={{ name: "record_created", params: { record_type: "daily_log" } }}>
        <Field label="日付" name="log_date" required><input id="log_date" name="log_date" type="date" defaultValue={todayJst()} /></Field>
        <Field label="実施者" name="performed_by" required><input id="performed_by" name="performed_by" type="text" /></Field>
        <div className="field wide">
          <span className="lbl">実施した項目（実施したものだけチェック）</span>
          <div className="checks">
            <label><input type="checkbox" name="cleaned" /> 清掃</label>
            <label><input type="checkbox" name="disinfected" /> 消毒</label>
            <label><input type="checkbox" name="patrolled" /> 巡回確認</label>
          </div>
        </div>
        <Field label="異常メモ" name="abnormality_notes" wide><textarea id="abnormality_notes" name="abnormality_notes" placeholder="体調不良・事故・施設の不具合など。なければ空欄" /></Field>
        <div className="field wide"><button className="btn" type="submit">記録する</button></div>
      </TrackedForm>
      <div className="card table-wrap">
        <h2>記録一覧</h2>
        <table>
          <thead><tr><th>日付</th><th>清掃</th><th>消毒</th><th>巡回</th><th>実施者</th><th>異常メモ</th><th>状態</th></tr></thead>
          <tbody>
            {logs.length === 0 && <tr><td colSpan={7} className="muted">まだ記録がありません。</td></tr>}
            {logs.map((l) => (
              <tr key={l.id} className={l.status === "draft" ? "is-draft" : ""}>
                <td>{fmt(l.log_date)}</td><td>{mark(l.cleaned)}</td><td>{mark(l.disinfected)}</td><td>{mark(l.patrolled)}</td>
                <td>{fmt(l.performed_by)}</td><td>{fmt(l.abnormality_notes)}</td>
                <td><StatusBadge status={l.status} /><IssueList issues={l.issues.filter((i) => i.severity === "error")} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
