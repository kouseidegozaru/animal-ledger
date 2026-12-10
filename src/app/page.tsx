import type { Metadata } from "next";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { supabaseEnv } from "@/lib/supabase/env";
import { TrackedLink } from "@/components/Tracked";
import { ENV_TRADER_URL, OPERATOR, PRICE_LABEL, SITE_NAME, TRIAL_DAYS } from "@/lib/site";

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

const PAINS = [
  ["紙・Excel台帳の負担", "取引・清掃・巡回の記録を紙やExcelで続けると、5年分の保管と探す手間が重くなります。"],
  ["立入検査への不安", "検査のときにすぐ見せられるか、印刷できるかが気になります。"],
  ["毎年5月30日の定期報告", "前年度分を、記録から数え直して様式第11の2にまとめるのは手間がかかります。"],
  ["繁殖の基準の管理", "犬の出産回数や交配時の年齢を、台帳を見返しながら確認するのは大変です。"],
];

const FEATURES = [
  ["個体台帳", "種・性別・生年月日・マイクロチップ番号・入手先などを個体ごとに記録します。"],
  ["取引・保管記録", "預かり・販売・貸出し・展示・訓練・譲受を記録します。必須項目が足りない記録は下書きにとどめ、確定台帳と分けます。"],
  ["日次記録", "清掃・消毒・巡回確認を日ごとに記録します。"],
  ["繁殖台帳と警告", "交配・出産を記録し、犬の生涯出産回数や犬・猫の交配時の年齢が基準を超えそうなときに警告します。"],
  ["定期報告の自動集計", "年度ごとに頭数と取引件数を集計し、様式第11の2の月別内訳（新規所有数・販売等数など）をCSVで出力します。"],
  ["立入出力", "期間を指定して全台帳をCSVで出力、またはそのまま印刷できます。"],
  ["監査ログ", "作成・変更・確定の履歴を追記専用で残します。"],
];

const INDUSTRIES = [
  ["保管", "ペットホテル・トリミング・ペットシッター", "預かり開始・終了の記録、日次の清掃・巡回の記録を残せます。"],
  ["販売・ブリーダー", "犬猫などの販売・繁殖", "取引記録と繁殖実施状況の記録、定期報告の集計に対応します。"],
  ["貸出し・展示・訓練・譲受飼養", "各種の動物取扱業", "業種ごとの取引記録を同じ台帳にまとめて管理できます。"],
];

const FAQ = [
  ["記録は5年間保存する必要がありますか？", `帳簿や記録台帳は5年間の保存が必要とされています（詳しくは環境省の案内をご確認ください）。本サービスは記録を保存する手段を提供するもので、法令遵守を保証するものではありません。`],
  ["台帳の様式は決まっていますか？", "台帳の様式は自由とされています。本サービスは、必要な項目を記録できる形式で提供しています。最終確認は自治体・環境省の最新案内でお願いします。"],
  ["立入検査のときに印刷できますか？", "「立入出力」画面で期間を指定し、CSV出力または印刷用の表示ができます。"],
  ["解約したらデータはどうなりますか？", "解約後は閲覧のみになり、その日から90日後にデータを削除します。削除の前に、出力機能からデータをダウンロードできます。"],
  ["無料期間中にカードを登録しないとどうなりますか？", `登録日から${TRIAL_DAYS}日間は無料です。カードを登録しなければ課金されず、期間の終了後は閲覧のみになります。`],
];

export default async function LandingPage() {
  const signedIn = await isSignedIn();
  const faqJsonLd = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: FAQ.map(([q, a]) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } })),
  };
  return (
    <>
      <header className="lp-header">
        <div className="inner">
          <span className="brand">🐾 {SITE_NAME}</span>
          <nav aria-label="メイン">
            {signedIn ? (
              <Link className="btn" href="/dashboard">ダッシュボードへ</Link>
            ) : (
              <>
                <Link href="/login">ログイン</Link>
                <TrackedLink className="btn" href="/signup" track={ctaTrack("lp_header")}>無料で始める</TrackedLink>
              </>
            )}
          </nav>
        </div>
      </header>
      <main className="lp">
        <section className="lp-hero">
          <h1>第一種動物取扱業者のための法定台帳</h1>
          <p className="lead">
            法定台帳の記録・5年保存、立入検査への対応、定期報告の自動集計を、ひとつのアプリで。
            ペットホテル・販売・ブリーダーなどの事業者向けです。
          </p>
          <div className="actions">
            {signedIn ? (
              <Link className="btn" href="/dashboard">ダッシュボードへ</Link>
            ) : (
              <>
                <TrackedLink className="btn" href="/signup" track={ctaTrack("lp_hero")}>無料で始める</TrackedLink>
                <Link className="btn secondary" href="/login">ログイン</Link>
              </>
            )}
          </div>
          <p className="muted">{PRICE_LABEL}・{TRIAL_DAYS}日間無料。カード未登録なら課金されません。</p>
        </section>

        <section>
          <h2>こんなお悩みはありませんか</h2>
          <div className="grid">
            {PAINS.map(([t, d]) => (<div className="card" key={t}><h3>{t}</h3><p>{d}</p></div>))}
          </div>
        </section>

        <section>
          <h2>どうぶつ台帳でできること</h2>
          <div className="grid">
            {FEATURES.map(([t, d]) => (<div className="card" key={t}><h3>{t}</h3><p>{d}</p></div>))}
          </div>
        </section>

        <section>
          <h2>業種別の使い方</h2>
          <div className="grid">
            {INDUSTRIES.map(([t, sub, d]) => (<div className="card" key={t}><h3>{t}</h3><p className="muted">{sub}</p><p>{d}</p></div>))}
          </div>
        </section>

        <section>
          <h2>料金</h2>
          <div className="card lp-price">
            <div className="big">月額980円<span className="muted">（税込）</span></div>
            <ul>
              <li>登録日から{TRIAL_DAYS}日間は無料トライアル</li>
              <li>カードを登録しなければ課金されません（期間終了後は閲覧のみ）</li>
              <li>1か月ごとの自動更新。設定画面からいつでも解約できます</li>
            </ul>
            {!signedIn && <TrackedLink className="btn" href="/signup" track={ctaTrack("lp_price")}>無料で始める</TrackedLink>}
          </div>
        </section>

        <section>
          <h2>よくある質問</h2>
          {FAQ.map(([q, a]) => (
            <details className="card" key={q}><summary>{q}</summary><p>{a}</p></details>
          ))}
          <p className="muted">
            法令の数値・期限・基準は変更されることがあります。最終確認は自治体および
            <a href={ENV_TRADER_URL} target="_blank" rel="noreferrer">環境省「第一種動物取扱業者の規制」</a>の最新の案内で行ってください。本サービスは記録・集計の支援ツールであり、法的助言ではありません。
          </p>
        </section>

        <section className="lp-operator">
          <p className="muted">運営: {OPERATOR.name} ／ お問い合わせ: {OPERATOR.email} ／ <Link href="/help">ヘルプ</Link></p>
        </section>
      </main>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(faqJsonLd).replace(/</g, "\\u003c") }} />
    </>
  );
}
