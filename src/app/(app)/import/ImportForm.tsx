"use client";

import { useActionState } from "react";
import { importAction, type ImportState } from "./actions";
import type { ImportKind } from "@/lib/import";

const KIND_OPTIONS: { value: ImportKind; label: string }[] = [
  { value: "animals", label: "個体台帳（animals）" },
  { value: "care-records", label: "取引・保管記録（care_records）" },
];

export default function ImportForm({ maxRows }: { maxRows: number }) {
  const [state, action, pending] = useActionState<ImportState, FormData>(importAction, { stage: "idle" });
  const rows = state.rows ?? [];
  const saved = rows.filter((r) => r.outcome === "saved").length;
  const errors = rows.filter((r) => r.outcome === "error").length;
  const withIssues = rows.filter((r) => r.outcome !== "error" && r.issues.some((i) => i.severity === "error")).length;
  return (
    <>
      <form action={action} className="card stack">
        <h2>1. CSV を選んで内容を確認</h2>
        <input type="hidden" name="mode" value="preview" />
        <div className="field">
          <label htmlFor="kind">取り込む台帳</label>
          <select id="kind" name="kind" defaultValue={state.kind ?? "animals"}>
            {KIND_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
        </div>
        <div className="field">
          <label htmlFor="file">CSV ファイル（UTF-8、最大{maxRows}行）</label>
          <input id="file" name="file" type="file" accept=".csv,text/csv" required />
        </div>
        <div><button className="btn secondary" type="submit" disabled={pending}>プレビュー</button></div>
      </form>

      {state.message && <div className="notice danger">{state.message}</div>}
      {state.ignoredColumns && state.ignoredColumns.length > 0 && (
        <div className="notice warn">次の列は読み取れないため無視しました: {state.ignoredColumns.join("、")}</div>
      )}

      {state.stage === "preview" && (
        <form action={action} className="card stack">
          <h2>2. 取り込み（{rows.length}行）</h2>
          <p>取り込んだ行はすべて下書きとして保存され、監査ログにも記録されます。必須項目が足りない行も下書きとして取り込まれるので、あとで一覧から編集して確定できます。</p>
          <input type="hidden" name="mode" value="import" />
          <input type="hidden" name="kind" value={state.kind} />
          <textarea name="csv" defaultValue={state.csv} hidden readOnly />
          <ResultTable rows={rows} />
          <div><button className="btn" type="submit" disabled={pending}>下書きとして取り込む</button></div>
        </form>
      )}

      {state.stage === "done" && (
        <div className="card stack">
          <h2>取り込み結果</h2>
          <div className={`notice ${errors > 0 ? "warn" : "ok"}`}>
            {saved}行を下書きとして保存しました{errors > 0 && `／${errors}行はエラーのため保存されていません`}
            {withIssues > 0 && `（うち${withIssues}行は、確定に必要な項目が足りていません）`}
          </div>
          <ResultTable rows={rows} />
        </div>
      )}
    </>
  );
}

function ResultTable({ rows }: { rows: NonNullable<ImportState["rows"]> }) {
  return (
    <div className="table-wrap">
      <table>
        <thead><tr><th>行</th><th>内容</th><th>結果</th><th>詳細</th></tr></thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.line}>
              <td>{r.line}</td>
              <td>{r.label}</td>
              <td>
                {r.outcome === "error" ? <span className="badge danger">エラー</span>
                  : r.outcome === "saved" ? <span className="badge ok">保存（下書き）</span>
                  : <span className="badge warn">取り込みできます（下書き）</span>}
              </td>
              <td>
                {r.error}
                {r.issues.length > 0 && (
                  <ul className="issues">
                    {r.issues.map((i, k) => <li key={k} className={i.severity}>{i.severity === "error" ? "⚠ " : "△ "}{i.message}</li>)}
                  </ul>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
