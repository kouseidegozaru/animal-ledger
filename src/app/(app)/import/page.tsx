import { requireLedger } from "@/lib/ledger/context";
import { IMPORT_KINDS, IMPORT_SPECS, MAX_IMPORT_ROWS } from "@/lib/import";
import { PageHeader } from "@/components/ui";
import ImportForm from "./ImportForm";

export default async function ImportPage() {
  await requireLedger();
  return (
    <>
      <PageHeader title="CSV インポート" desc="既存の台帳（Excel 等）から、個体台帳・取引保管記録を CSV でまとめて取り込みます。" />
      <div className="card stack">
        <h2>手順</h2>
        <ol>
          <li>テンプレート CSV をダウンロードし、Excel 等で内容を入力します（文字コードは UTF-8）。</li>
          <li>ファイルを選んでプレビューし、各行の検証結果を確認します。</li>
          <li>「下書きとして取り込む」を押すと、<strong>すべて下書き</strong>として保存されます（監査ログに記録）。不備のない行は、一覧で開いて保存し直すと確定できます。</li>
        </ol>
        <p className="muted">1回の上限は{MAX_IMPORT_ROWS}行。1行が失敗しても他の行の取り込みは続けます。種・性別・種別は英語キーで入力し、日付は YYYY-MM-DD で入力してください。</p>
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
          <p className="muted">ヘッダ行は日本語・英語キーのどちらでも読み取れます。</p>
          <table>
            <thead><tr><th>日本語ヘッダ</th><th>英語キー</th><th>入力のしかた</th><th>例</th></tr></thead>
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
