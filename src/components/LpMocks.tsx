// LP 用の実UI再構築（画像ではなく HTML/CSS）。表示は架空のデータで、装飾扱い（aria-hidden）。
// スタイルは globals.css の `.ld` スコープ。

/** 台帳の罫線をモチーフにした文字ロゴ用マーク（絵文字は使わない） */
export function LogoMark() {
  return (
    <svg className="ld-mark" viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" focusable="false">
      <rect width="24" height="24" rx="6" fill="currentColor" />
      <path d="M7 8h10M7 12h10M7 16h6" stroke="#fff" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}

export function CheckIcon() {
  return (
    <svg className="ld-check" viewBox="0 0 20 20" width="20" height="20" aria-hidden="true" focusable="false">
      <circle cx="10" cy="10" r="10" fill="currentColor" opacity=".12" />
      <path d="m5.8 10.4 2.8 2.8 5.6-6" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

const SIDE = ["個体台帳", "取引・保管", "日次記録", "繁殖台帳", "定期報告", "立入出力"];

/** ヒーロー: 繁殖警告が出ている個体と、集計済みの定期報告が読める画面 */
export function HeroMock() {
  return (
    <div className="ld-app" aria-hidden="true">
      <div className="ld-app-side">
        <div className="ld-app-brand"><LogoMark />どうぶつ台帳</div>
        {SIDE.map((s) => (<span key={s} className={s === "繁殖台帳" ? "on" : undefined}>{s}</span>))}
      </div>
      <div className="ld-app-main">
        <div className="ld-app-head">
          <strong>繁殖台帳</strong>
          <span className="ld-pill ld-pill-warn">警告 1件</span>
        </div>
        <div className="ld-app-stats">
          <div><small>在籍の個体</small><b>18</b></div>
          <div><small>今年度の取引</small><b>42<i>件</i></b></div>
          <div><small>定期報告</small><b className="ld-accent-text">集計済み</b></div>
        </div>
        <div className="ld-app-table">
          <div className="ld-app-row ld-app-th"><span>名前</span><span>種</span><span>生涯出産</span><span>状態</span></div>
          <div className="ld-app-row ld-app-hot"><span>モカ</span><span>犬</span><span>6 / 6 回</span><span><em className="ld-pill ld-pill-warn">上限</em></span></div>
          <div className="ld-app-row"><span>ココ</span><span>犬</span><span>3 / 6 回</span><span><em className="ld-pill">記録中</em></span></div>
          <div className="ld-app-row"><span>ルナ</span><span>猫</span><span>2 回</span><span><em className="ld-pill">記録中</em></span></div>
          <div className="ld-app-row"><span>ハナ</span><span>犬</span><span>1 / 6 回</span><span><em className="ld-pill">記録中</em></span></div>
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
      <div className="ld-note ld-note-warn">必須項目が足りないため、下書きとして保存されます。</div>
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
      <div className="ld-panel-head"><strong>立入出力</strong><span className="ld-pill">期間を指定</span></div>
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
