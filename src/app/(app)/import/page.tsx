import { requireLedger } from "@/lib/ledger/context";
import { IMPORT_KINDS, IMPORT_SPECS, MAX_IMPORT_ROWS } from "@/lib/import";
import { PageHeader } from "@/components/ui";
import ImportForm from "./ImportForm";

export default async function ImportPage() {
  await requireLedger();
  return (
    <>
      <PageHeader title="CSV インポート" desc="Excel などで管理している台帳を、CSV でまとめて取り込めます（個体台帳と取引・保管記録）。" />
      <div className="card stack">
        <h2>手順</h2>
        <ol>
          <li>テンプレート CSV をダウンロードして、Excel などで入力してください（文字コードは UTF-8）。</li>
          <li>ファイルを選んでプレビューし、各行が正しく読み取れるか確認してください。</li>
          <li>「下書きとして取り込む」を押すと、<strong>すべて下書き</strong>として保存されます（監査ログに記録）。問題のない行は、一覧で開いて保存し直すと確定できます。</li>
        </ol>
        <p className="muted">1回に取り込めるのは{MAX_IMPORT_ROWS}行までです。1行でエラーが起きても、ほかの行の取り込みは続きます。種・性別・種別は英語キーで、日付は YYYY-MM-DD の形式で入力してください。</p>
        <div className="actions">
          {IMPORT_KINDS.map((k) => (
            <a key={k} className="btn secondary" href={`/import/template/${k}`}>{IMPORT_SPECS[k].title}のテンプレート</a>
          ))}
        </div>
      </div>
      <ImportForm maxRows={MAX_IMPORT_ROWS} />
      {IMPORT_KINDS.map((k) => (
        <div key={k} className="card table-wrap">
          <h2>{IMPORT_SPECS[k].title}の列（日本語ヘッダ ⇔ 英語キー）</h2>
          <p className="muted">ヘッダー行は、日本語でも英語キーでも読み取れます。</p>
          <table>
            <thead><tr><th>日本語ヘッダー</th><th>英語キー</th><th>入力のしかた</th><th>例</th></tr></thead>
            <tbody>
              {IMPORT_SPECS[k].columns.map((c) => (
                <tr key={c.key}><td>{c.header}</td><td><code>{c.key}</code></td><td>{c.note || "自由記述"}</td><td>{c.sample}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
      ))}
    </>
  );
}
