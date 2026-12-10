import type { Metadata } from "next";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { supabaseEnv } from "@/lib/supabase/env";
import { TrackedLink } from "@/components/Tracked";
import { J } from "@/components/Jp";
import { LpTabs } from "@/components/LpTabs";
import { CheckIcon, ExportMock, HeroMock, LogoMark, RecordMock, ReportMock } from "@/components/LpMocks";
import { ENV_TRADER_URL, LEGAL_DOCS, OPERATOR, PRICE_LABEL, SITE_NAME, TRIAL_DAYS } from "@/lib/site";

export const metadata: Metadata = {
  title: { absolute: "動物取扱業 台帳アプリ｜ペットホテル・繁殖台帳・定期報告 | どうぶつ台帳" },
  description:
    "第一種動物取扱業者向けの台帳アプリ。ペットホテル・販売・ブリーダーの取引・保管記録、日次記録、繁殖台帳、定期報告（様式第11の2）の自動集計、立入検査用の出力を5年保存で管理。月額980円、30日間無料。",
  alternates: { canonical: "/" },
};

// ログイン状態でボタンが変わるため、静的に事前生成しない
export const dynamic = "force-dynamic";

async function isSignedIn(): Promise<boolean> {
  if (!supabaseEnv()) return false;
  try {
    const supabase = await createClient();
    const { data } = await supabase.auth.getUser();
    return !!data.user;
  } catch {
    return false;
  }
}

/** 登録CTA: cta_click + begin_registration（location で設置箇所を区別）。個人情報は含めない */
const ctaTrack = (location: string) => [
  { name: "cta_click", params: { location } },
  { name: "begin_registration", params: { location } },
];

const INDUSTRY_CHIPS = ["ペットホテル", "トリミング", "ペットシッター", "販売", "ブリーダー", "貸出し", "展示", "訓練", "譲受飼養"];

const INDUSTRIES = [
  ["保管", "ペットホテル・トリミング・ペットシッター", "預かり開始・終了の記録と、日次の清掃・消毒・巡回の記録を残せます。"],
  ["販売・ブリーダー", "犬猫などの販売・繁殖", "取引記録と繁殖の記録、定期報告の集計に対応します。出産回数・交配年齢の警告も出ます。"],
  ["貸出し・展示・訓練・譲受飼養", "各種の動物取扱業", "業種ごとの取引・保管記録を、同じ台帳にまとめて管理できます。"],
];

/** 不安 → 解決（見出しは数字・事実） */
const WORRIES = [
  ["立入検査", "検査のとき、すぐに見せられるだろうか。", "期間を指定して、全台帳をCSVで出力できます。そのまま印刷もできます。"],
  ["5月30日", "毎年、記録から数え直して様式第11の2にまとめるのが大変。", "年度を選ぶと頭数と取引件数を自動で集計し、月別内訳をCSVで出力します。"],
  ["6回", "犬の出産回数や交配時の年齢を、台帳を見返して確認している。", "繁殖の記録から回数と年齢を集計し、基準を超えそうなときに警告します。"],
  ["5年分", "紙やExcelで、5年分を保管して探すのが重い。", "記録に保存期限を持たせて、保管と検索をひとつの台帳で行えます。"],
];

const STEPS = [
  ["登録する", "事業所と個体を登録します。既存の台帳はCSVでまとめて取り込めます（取り込みは下書き保存）。"],
  ["日々記録する", "預かり・販売などの取引記録、清掃・消毒・巡回の日次記録、繁殖の記録を入力します。"],
  ["集計して出力する", "年度ごとに定期報告を集計し、立入検査向けに期間を指定してCSV出力・印刷します。"],
];

const INCLUDED = [
  "個体台帳・取引・保管記録", "日次記録（清掃・消毒・巡回）", "繁殖台帳と警告", "定期報告の自動集計とCSV出力",
  "立入検査用の期間指定CSV・印刷", "監査ログ（追記専用）", "CSVインポート", "スタッフ招待（責任者／スタッフ権限）",
];

const COMPARE = [
  ["定期報告の集計", "記録から手作業で数え直す", "年度を指定して自動集計し、CSVで出力"],
  ["5年間の保管", "保管場所とファイルの管理が必要", "記録に保存期限を持たせて保管・検索"],
  ["繁殖の回数管理", "台帳を見返して確認", "犬の出産回数と犬・猫の交配年齢を集計し、基準を超えそうなときに警告"],
  ["立入検査時の出力", "探して印刷・コピー", "期間を指定してCSV出力・印刷"],
  ["スタッフとの共有", "ファイルの受け渡しが必要", "スタッフを招待して同じ台帳を共有（権限は責任者・スタッフ）"],
];

const FACTS = [
  ["5年", "記録台帳・帳簿の保存", "法令上、帳簿・記録台帳は5年間の保存が必要とされています。5年保存の前提で管理します。"],
  ["第11の2", "定期報告の様式", "環境省の様式第11の2の月別内訳（新規所有数・販売等数など）を、記録から集計してCSVで出力します。"],
  ["追記専用", "監査ログ", "作成・変更・確定の履歴を追記専用で残します。"],
  ["CSV", "データの持ち出し", "出力・印刷はいつでも可能です。閲覧のみの状態でも行えます。"],
];

const FAQ = [
  ["記録は5年間保存する必要がありますか？", `帳簿や記録台帳は5年間の保存が必要とされています（詳しくは環境省の案内をご確認ください）。本サービスは記録を保存する手段を提供するもので、法令遵守を保証するものではありません。`],
  ["台帳の様式は決まっていますか？", "台帳の様式は自由とされています。本サービスは、必要な項目を記録できる形式で提供しています。最終確認は自治体・環境省の最新案内でお願いします。"],
  ["立入検査のときに印刷できますか？", "「立入出力」画面で期間を指定し、CSV出力または印刷用の表示ができます。"],
  ["解約したらデータはどうなりますか？", "解約後は閲覧のみになり、その日から90日後にデータを削除します。削除の前に、出力機能からデータをダウンロードできます。"],
  ["スタッフと一緒に使えますか？", "責任者がスタッフを招待すると、同じ台帳を閲覧・記録できます。事業所設定の変更や定期報告の提出済み化は責任者のみが行えます。"],
  ["今ある紙やExcelの台帳は移せますか？", "個体台帳と取引・保管記録は、CSVで取り込めます（上限200行・1MB）。取り込んだ記録はすべて下書きとして保存され、内容を確認してから確定します。"],
  ["無料期間中にカードを登録しないとどうなりますか？", `登録日から${TRIAL_DAYS}日間は無料です。カードを登録しなければ課金されず、期間の終了後は閲覧のみになります。`],
];

/** 次の定期報告の締切（毎年5月30日・前年度分）までの残り日数。日本時間で計算する */
function reportDeadline(): { days: number; label: string } {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Tokyo", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date());
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value);
  const today = Date.UTC(get("year"), get("month") - 1, get("day"));
  let year = get("year");
  let deadline = Date.UTC(year, 4, 30); // 5月30日
  if (today > deadline) { year += 1; deadline = Date.UTC(year, 4, 30); }
  const days = Math.round((deadline - today) / 86_400_000);
  return { days, label: `${year}年5月30日` };
}

export default async function LandingPage() {
  const signedIn = await isSignedIn();
  const dl = reportDeadline();
  const faqJsonLd = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: FAQ.map(([q, a]) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } })),
  };
  const deadlineText = dl.days === 0 ? "本日が定期報告の締切日" : `定期報告の締切まであと${dl.days}日`;

  const tabs = [
    {
      id: "record", label: "記録する", title: <J>日々の記録を、確定台帳と下書きに分けて残す</J>,
      body: (
        <>
          <p><J>個体の情報、預かり・販売・貸出し・展示・訓練・譲受の取引・保管記録、清掃・消毒・巡回の日次記録を入力します。</J></p>
          <p><J>必須項目が足りない記録は下書きにとどめ、確定した台帳と分けて管理します。既存の台帳はCSVで取り込めます。</J></p>
        </>
      ),
      visual: <RecordMock />,
    },
    {
      id: "total", label: "集計する", title: <J>定期報告の集計と、繁殖の基準を自動で</J>,
      body: (
        <>
          <p><J>年度を選ぶと、頭数と取引件数を集計し、様式第11の2の月別内訳（新規所有数・販売等数など）をCSVで出力できます。</J></p>
          <p><J>繁殖台帳では、犬の生涯出産回数や、犬・猫の交配時の年齢が基準を超えそうなときに警告します。</J></p>
        </>
      ),
      visual: <ReportMock />,
    },
    {
      id: "export", label: "出力する", title: <J>立入検査には、期間を指定してそのまま出す</J>,
      body: (
        <>
          <p><J>期間を指定して全台帳をCSVで出力、またはそのまま印刷できます。</J></p>
          <p><J>作成・変更・確定の履歴は監査ログに追記専用で残るため、記録の経緯をたどれます。</J></p>
        </>
      ),
      visual: <ExportMock />,
    },
  ];

  return (
    <div className="ld">
      <header className="ld-header">
        <div className="ld-wrap ld-header-in">
          <Link href="/" className="ld-brand" aria-label={`${SITE_NAME} トップ`}><LogoMark />{SITE_NAME}</Link>
          <nav aria-label="メイン" className="ld-nav">
            {signedIn ? (
              <Link className="ld-btn ld-btn-sm" href="/dashboard">ダッシュボードへ</Link>
            ) : (
              <>
                <Link className="ld-navlink" href="/login">ログイン</Link>
                <TrackedLink className="ld-btn ld-btn-sm" href="/signup" track={ctaTrack("lp_header")}>
                  <span className="ld-hide-sm">{TRIAL_DAYS}日間</span>無料ではじめる
                </TrackedLink>
              </>
            )}
          </nav>
        </div>
      </header>

      <main className="ld-main">
        <section className="ld-hero" aria-labelledby="ld-h1">
          <div className="ld-wrap">
            <ul className="ld-facts" aria-label="サービスの要点">
              <li><J>様式第11の2に対応</J></li>
              <li><J>5年保存の前提で管理</J></li>
              <li className="ld-fact-deadline">
                <span><J>{deadlineText}</J></span>
                <small>締切日 <span className="ld-nw">{dl.label}</span></small>
              </li>
            </ul>
            <h1 id="ld-h1">
              <span className="ld-ph"><J>第一種動物取扱業の|ための、</J></span>
              <span className="ld-ph">法定記録台帳。</span>
            </h1>
            <p className="ld-lead">
              <J>ペットホテル・トリミング・シッター、販売、ブリーダー、貸出し、展示、訓練、譲受飼養まで。</J>
              <J>日々の記録から、定期報告の集計までを、ひとつにまとめて管理できます。</J>
            </p>
            <div className="ld-actions">
              {signedIn ? (
                <Link className="ld-btn ld-btn-lg" href="/dashboard">ダッシュボードへ</Link>
              ) : (
                <>
                  <TrackedLink className="ld-btn ld-btn-lg" href="/signup" track={ctaTrack("lp_hero")}>{TRIAL_DAYS}日間無料ではじめる</TrackedLink>
                  <a className="ld-btn ld-btn-lg ld-btn-ghost" href="#price">料金を見る</a>
                </>
              )}
            </div>
            {!signedIn && (
              <ul className="ld-assure" aria-label="ご利用条件">
                <li><CheckIcon /><J>クレジットカード不要</J></li>
                <li><CheckIcon /><J>自動で有料に移行しません</J></li>
                <li><CheckIcon /><J>{PRICE_LABEL}</J></li>
              </ul>
            )}
          </div>
          <div className="ld-wrap ld-stage-wrap">
            <div className="ld-stage">
              <div className="ld-stage-clip"><HeroMock /></div>
              <div className="ld-float ld-float-a" aria-hidden="true">
                <span className="ld-pill ld-pill-warn">繁殖警告</span>
                <p><J>モカの生涯出産回数が、上限の6回に達しています。</J></p>
              </div>
              <div className="ld-float ld-float-b" aria-hidden="true">
                <span className="ld-pill ld-pill-ok">集計済み</span>
                <p><J>{`定期報告の締切まであと${dl.days}日。月別内訳をCSVで出力できます。`}</J></p>
              </div>
            </div>
            <p className="ld-caption">画面イメージ（表示は架空のデータです）</p>
          </div>
        </section>

        <section className="ld-section ld-soft" aria-labelledby="ld-industry">
          <div className="ld-wrap">
            <p className="ld-eyebrow">対象の業種</p>
            <h2 id="ld-industry" className="ld-reveal"><J>自分の業種の台帳として、|そのまま使えます</J></h2>
            <ul className="ld-chips" aria-label="対応する業種">
              {INDUSTRY_CHIPS.map((c) => (<li key={c}>{c}</li>))}
            </ul>
            <div className="ld-cols3">
              {INDUSTRIES.map(([t, sub, d]) => (
                <div className="ld-col" key={t}>
                  <h3><J>{t}</J></h3>
                  <p className="ld-sub"><J>{sub}</J></p>
                  <p><J>{d}</J></p>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section className="ld-section" aria-labelledby="ld-worry">
          <div className="ld-wrap">
            <p className="ld-eyebrow">よくある不安と、その解決</p>
            <h2 id="ld-worry" className="ld-reveal"><J>法定の記録で、|手が止まりやすいところ</J></h2>
            <div className="ld-worries">
              {WORRIES.map(([big, q, a]) => (
                <div className="ld-worry ld-reveal" key={big}>
                  <h3 className="ld-big">{big}</h3>
                  <p className="ld-q"><span className="ld-tag">不安</span><J>{q}</J></p>
                  <p className="ld-a"><span className="ld-tag ld-tag-a">解決</span><J>{a}</J></p>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section className="ld-section ld-soft" aria-labelledby="ld-features">
          <div className="ld-wrap">
            <p className="ld-eyebrow">できること</p>
            <h2 id="ld-features" className="ld-reveal"><J>記録する、集計する、出力する</J></h2>
            <LpTabs tabs={tabs} />
            <p className="ld-more">
              <J>ほかにも、CSVインポート、スタッフ招待（責任者／スタッフ権限）、追記専用の監査ログに対応しています。</J>
            </p>
          </div>
        </section>

        <section className="ld-section" aria-labelledby="ld-steps">
          <div className="ld-wrap">
            <p className="ld-eyebrow">はじめかた</p>
            <h2 id="ld-steps" className="ld-reveal"><J>使い方は3ステップ</J></h2>
            <ol className="ld-steps">
              {STEPS.map(([t, d], i) => (
                <li key={t}>
                  <span className="ld-stepno" aria-hidden="true">0{i + 1}</span>
                  <h3><J>{t}</J></h3>
                  <p><J>{d}</J></p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section className="ld-section ld-soft" id="price" aria-labelledby="ld-price">
          <div className="ld-wrap">
            <p className="ld-eyebrow">料金</p>
            <h2 id="ld-price" className="ld-reveal"><J>料金は、ひとつだけ</J></h2>
            <div className="ld-pricecard">
              <div className="ld-priceleft">
                <p className="ld-pricenum"><span className="ld-yen">月額</span>980<span className="ld-yen">円（税込）</span></p>
                <p className="ld-pricetrial"><J>{`登録から${TRIAL_DAYS}日間は無料`}</J></p>
                <p className="ld-sub"><J>有料の登録後は1か月ごとの自動更新で、設定画面からいつでも解約できます。解約後も、次の課金日の前日まで利用できます。</J></p>
                {!signedIn && (
                  <TrackedLink className="ld-btn ld-btn-lg" href="/signup" track={ctaTrack("lp_price")}>{TRIAL_DAYS}日間無料ではじめる</TrackedLink>
                )}
                <p className="ld-note-small">詳しくは<Link href="/legal/tokushoho">特定商取引法に基づく表記</Link>をご確認ください。</p>
              </div>
              <div className="ld-priceright">
                <h3>含まれるもの</h3>
                <ul className="ld-checklist">
                  {INCLUDED.map((x) => (<li key={x}><CheckIcon /><span><J>{x}</J></span></li>))}
                </ul>
                <h3>あんしんのために</h3>
                <ul className="ld-checklist">
                  <li><CheckIcon /><span><J>カード登録なしで始められ、登録しなければ課金されません</J></span></li>
                  <li><CheckIcon /><span><J>無料期間が終わっても自動で有料に移行せず、閲覧のみになります</J></span></li>
                  <li><CheckIcon /><span><J>閲覧のみの状態でも、閲覧・CSV出力・印刷ができます</J></span></li>
                  <li><CheckIcon /><span><J>閲覧のみから90日後にデータを削除します（削除前にCSVで出力できます）</J></span></li>
                </ul>
              </div>
            </div>
          </div>
        </section>

        <section className="ld-section" aria-labelledby="ld-compare">
          <div className="ld-wrap">
            <p className="ld-eyebrow">比較</p>
            <h2 id="ld-compare" className="ld-reveal"><J>紙・Excel管理との比較</J></h2>
            <table className="ld-compare">
              <caption className="sr-only">紙・Excelでの管理とどうぶつ台帳の比較</caption>
              <thead><tr><th scope="col">項目</th><th scope="col">紙・Excel管理</th><th scope="col">{SITE_NAME}</th></tr></thead>
              <tbody>
                {COMPARE.map(([k, a, b]) => (
                  <tr key={k}>
                    <th scope="row"><J>{k}</J></th>
                    <td data-label="紙・Excel管理"><J>{a}</J></td>
                    <td data-label={SITE_NAME}><J>{b}</J></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className="ld-section ld-soft" aria-labelledby="ld-trust">
          <div className="ld-wrap">
            <p className="ld-eyebrow">法令と記録の根拠</p>
            <h2 id="ld-trust" className="ld-reveal"><J>法令の数字に合わせて、|記録を設計しています</J></h2>
            <div className="ld-trustgrid">
              {FACTS.map(([big, t, d]) => (
                <div className="ld-fact" key={big}>
                  <p className="ld-big">{big}</p>
                  <h3><J>{t}</J></h3>
                  <p><J>{d}</J></p>
                </div>
              ))}
            </div>
            <p className="ld-legal">
              <J>本サービスは記録・集計の支援ツールであり、法令の遵守を保証するものではなく、法的助言でもありません。法令の数値・期限・基準は変更されることがあります。最終確認は自治体および</J>
              <a href={ENV_TRADER_URL} target="_blank" rel="noreferrer">環境省「第一種動物取扱業者の規制」</a>の最新の案内で行ってください。
            </p>
          </div>
        </section>

        <section className="ld-section" aria-labelledby="ld-faq">
          <div className="ld-wrap ld-narrow">
            <p className="ld-eyebrow">FAQ</p>
            <h2 id="ld-faq" className="ld-reveal"><J>よくある質問</J></h2>
            <div className="ld-faq">
              {FAQ.map(([q, a]) => (
                <details key={q}><summary><span><J>{q}</J></span></summary><p><J>{a}</J></p></details>
              ))}
            </div>
          </div>
        </section>

        {!signedIn && (
          <section className="ld-final" aria-labelledby="ld-final">
            <div className="ld-wrap">
              <h2 id="ld-final"><J>{`${TRIAL_DAYS}日間、|無料で記録をはじめましょう`}</J></h2>
              <p><J>{`${PRICE_LABEL}。カード登録は不要で、自動で有料に移行することもありません。`}</J></p>
              <TrackedLink className="ld-btn ld-btn-lg ld-btn-onDark" href="/signup" track={ctaTrack("lp_final")}>{TRIAL_DAYS}日間無料ではじめる</TrackedLink>
            </div>
          </section>
        )}
      </main>

      <footer className="ld-footer">
        <div className="ld-wrap ld-footer-in">
          <div>
            <p className="ld-brand"><LogoMark />{SITE_NAME}</p>
            <p className="ld-sub">運営: {OPERATOR.name}</p>
            <p className="ld-sub">お問い合わせ: <a href={`mailto:${OPERATOR.email}`}>{OPERATOR.email}</a></p>
          </div>
          <nav aria-label="フッター" className="ld-footnav">
            <Link href="/help">ヘルプ</Link>
            {LEGAL_DOCS.map((d) => (<Link key={d.slug} href={`/legal/${d.slug}`}>{d.title}</Link>))}
            <a href={ENV_TRADER_URL} target="_blank" rel="noreferrer">環境省の案内</a>
          </nav>
        </div>
        <div className="ld-wrap">
          <p className="ld-disclaimer">
            <J>本サービスは記録・集計の支援ツールであり、法的助言ではありません。法令の数値・期限・基準（保存年限5年、定期報告の期限5月30日、犬の生涯出産回数の上限6回など）は、最終確認を必ず自治体・環境省の最新案内で行ってください。</J>
          </p>
        </div>
      </footer>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(faqJsonLd).replace(/</g, "\\u003c") }} />
    </div>
  );
}
