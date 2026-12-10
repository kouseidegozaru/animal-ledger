// LP 用の実UI再構築（画像ではなく HTML/CSS）。表示は架空のデータで、装飾扱い（aria-hidden）。
// スタイルは globals.css の `.ld` スコープ。
import type { ReactNode } from "react";

/** 台帳（罫線）と肉球を抽象化したマーク。絵文字は使わない */
export function LogoMark() {
  return (
    <svg className="ld-mark" viewBox="0 0 24 24" width="28" height="28" aria-hidden="true" focusable="false">
      <rect width="24" height="24" rx="7" fill="currentColor" />
      <ellipse cx="12" cy="13.4" rx="3.6" ry="2.9" fill="#fff" />
      <circle cx="7.4" cy="10.6" r="1.5" fill="#fff" />
      <circle cx="10.4" cy="7.4" r="1.5" fill="#fff" />
      <circle cx="13.6" cy="7.4" r="1.5" fill="#fff" />
      <circle cx="16.6" cy="10.6" r="1.5" fill="#fff" />
      <path d="M6.5 18.6h11" stroke="#fff" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}

const ICONS: Record<string, string> = {
  animal: "M12 4 4 8v8l8 4 8-4V8l-8-4Zm0 0v16M4 8l8 4 8-4",
  deal: "M4 8h13l-3-3M20 16H7l3 3",
  daily: "M5 5h14v14H5zM5 10h14M9 3v4M15 3v4",
  breed: "M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10Z",
  report: "M7 3h8l4 4v14H7zM15 3v4h4M10 12h6M10 16h6",
  export: "M12 4v11m0 0-4-4m4 4 4-4M5 20h14",
};

/** 線画の小さなアイコン（モック用）。currentColor で描く */
function Ico({ name }: { name: keyof typeof ICONS }) {
  return (
    <svg className="ld-ico" viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d={ICONS[name]} />
    </svg>
  );
}

/** 個体のイニシャル（無地の丸） */
function Av({ children }: { children: string }) {
  return <i className="ld-av">{children}</i>;
}

export function CheckIcon() {
  return (
    <svg className="ld-check" viewBox="0 0 20 20" width="20" height="20" aria-hidden="true" focusable="false">
      <circle cx="10" cy="10" r="10" fill="currentColor" opacity=".12" />
      <path d="m5.8 10.4 2.8 2.8 5.6-6" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

const SIDE: [string, keyof typeof ICONS][] = [["個体台帳", "animal"], ["取引・保管", "deal"], ["日次記録", "daily"], ["繁殖記録", "breed"], ["定期報告", "report"], ["立入出力", "export"]];

/** ヒーロー: 繁殖警告が出ている個体と、集計済みの定期報告が読める画面 */
export function HeroMock() {
  return (
    <div className="ld-app" aria-hidden="true">
      <div className="ld-app-side">
        <div className="ld-app-brand"><LogoMark />どうぶつ台帳</div>
        {SIDE.map(([s, ic]) => (<span key={s} className={s === "繁殖記録" ? "on" : undefined}><Ico name={ic} />{s}</span>))}
      </div>
      <div className="ld-app-main">
        <div className="ld-app-head">
          <strong>繁殖記録</strong>
          <span className="ld-pill ld-pill-warn">警告 1件</span>
        </div>
        <div className="ld-app-stats">
          <div><small>在籍中の個体</small><b>18</b></div>
          <div><small>今年度の取引</small><b>42<i>件</i></b></div>
          <div><small>定期報告</small><b className="ld-accent-text">集計済み</b></div>
        </div>
        <div className="ld-app-table">
          <div className="ld-app-row ld-app-th"><span>名前</span><span>種</span><span>生涯出産回数</span><span>状態</span></div>
          <div className="ld-app-row ld-app-hot"><span className="ld-name"><Av>モ</Av>モカ</span><span>犬</span><span>6 / 6 回</span><span><em className="ld-pill ld-pill-warn">上限</em></span></div>
          <div className="ld-app-row"><span className="ld-name"><Av>コ</Av>ココ</span><span>犬</span><span>3 / 6 回</span><span><em className="ld-pill">記録中</em></span></div>
          <div className="ld-app-row"><span className="ld-name"><Av>ル</Av>ルナ</span><span>猫</span><span>2 回</span><span><em className="ld-pill">記録中</em></span></div>
          <div className="ld-app-row"><span className="ld-name"><Av>ハ</Av>ハナ</span><span>犬</span><span>1 / 6 回</span><span><em className="ld-pill">記録中</em></span></div>
        </div>
      </div>
    </div>
  );
}

/** 記録する: 必須項目が不足した記録は下書きになる */
export function RecordMock() {
  return (
    <div className="ld-panel" aria-hidden="true">
      <div className="ld-panel-head"><strong>取引・保管記録</strong><span className="ld-pill">預かり</span></div>
      <div className="ld-form">
        <div><small>個体</small><span>サンプル A（犬）</span></div>
        <div><small>預かり開始</small><span>2026-12-01</span></div>
        <div className="ld-miss"><small>入手先</small><span>未入力</span></div>
      </div>
      <div className="ld-note ld-note-warn">必須項目が未入力のため、下書きとして保存されます。</div>
      <div className="ld-app-table">
        <div className="ld-app-row ld-app-th ld-rec"><span>記録</span><span>日付</span><span>状態</span></div>
        <div className="ld-app-row ld-rec"><span>預かり</span><span>12/01</span><span><em className="ld-pill ld-pill-warn">下書き</em></span></div>
        <div className="ld-app-row ld-rec"><span>清掃・消毒</span><span>12/01</span><span><em className="ld-pill ld-pill-ok">確定</em></span></div>
        <div className="ld-app-row ld-rec"><span>巡回確認</span><span>12/01</span><span><em className="ld-pill ld-pill-ok">確定</em></span></div>
      </div>
    </div>
  );
}

/** 集計する: 定期報告（様式第11の2）の月別内訳 */
export function ReportMock() {
  const rows: [string, string, string][] = [["4月", "3", "2"], ["5月", "1", "4"], ["6月", "2", "1"], ["7月", "0", "3"]];
  return (
    <div className="ld-panel" aria-hidden="true">
      <div className="ld-panel-head"><strong>定期報告（様式第11の2）</strong><span className="ld-pill ld-pill-ok">集計済み</span></div>
      <div className="ld-app-table">
        <div className="ld-app-row ld-app-th ld-rep"><span>月</span><span>新規所有数</span><span>販売等数</span></div>
        {rows.map(([m, a, b]) => (
          <div className="ld-app-row ld-rep" key={m}><span>{m}</span><span className="num">{a}</span><span className="num">{b}</span></div>
        ))}
      </div>
      <div className="ld-panel-foot"><span className="ld-fakebtn">CSVで出力</span></div>
    </div>
  );
}

/** 出力する: 期間指定の出力と、追記専用の監査ログ */
export function ExportMock() {
  return (
    <div className="ld-panel" aria-hidden="true">
      <div className="ld-panel-head"><strong>立入検査用のCSV出力</strong><span className="ld-pill">期間を指定</span></div>
      <div className="ld-form">
        <div><small>開始日</small><span>2026-04-01</span></div>
        <div><small>終了日</small><span>2026-12-10</span></div>
      </div>
      <div className="ld-panel-foot"><span className="ld-fakebtn">CSVで出力</span><span className="ld-fakebtn ld-fakebtn-quiet">印刷</span></div>
      <div className="ld-log">
        <small>監査ログ（追記専用）</small>
        <div><span>12/08 10:12</span><span>取引記録を確定</span></div>
        <div><span>12/05 16:40</span><span>繁殖記録を作成</span></div>
        <div><span>12/01 09:03</span><span>日次記録を作成</span></div>
      </div>
    </div>
  );
}

/** PCモニターの枠（ベゼル＋スタンド）。中身は画面として表示する */
export function Monitor({ children }: { children: ReactNode }) {
  return (
    <div className="ld-monitor-wrap">
      <div className="ld-monitor">
        <div className="ld-monitor-screen">{children}</div>
      </div>
      <div className="ld-monitor-neck" aria-hidden="true" />
      <div className="ld-monitor-base" aria-hidden="true" />
    </div>
  );
}

/** スマホ画面（日次記録の簡易表示） */
export function PhoneMock() {
  return (
    <div className="ld-phone" aria-hidden="true">
      <div className="ld-phone-screen">
        <div className="ld-phone-head"><LogoMark />どうぶつ台帳</div>
        <p className="ld-phone-title">日次記録</p>
        <div className="ld-phone-card">
          <small>今日の記録</small>
          <b>12<i>件</i></b>
        </div>
        <ul className="ld-phone-list">
          <li><span>清掃・消毒</span><i className="ld-pill">確定</i></li>
          <li><span>巡回確認</span><i className="ld-pill">確定</i></li>
          <li><span>預かり開始</span><i className="ld-pill ld-pill-warn">下書き</i></li>
        </ul>
        <span className="ld-phone-btn">記録する</span>
      </div>
    </div>
  );
}
