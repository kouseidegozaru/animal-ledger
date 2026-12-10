import { ENV_TRADER_URL, OPERATOR, PRICE_LABEL, PUBLIC_PAGES, SITE_NAME, SITE_TAGLINE, SITE_URL, TRIAL_DAYS } from "@/lib/site";

// 生成AI・クローラ向けの平文の説明。事実のみを書き、誇大な表現・法令の断定は避ける。
export function GET() {
  const body = `# ${SITE_NAME}

> ${SITE_TAGLINE}。第一種動物取扱業者が、動物愛護管理法に基づく記録台帳の作成と5年保存、立入検査への対応、定期報告（様式第11の2）の集計を支援する Web サービス。

## サービスの事実
- 提供者: ${OPERATOR.name}（個人事業者）。問い合わせ: ${OPERATOR.email}
- 料金: ${PRICE_LABEL}。登録日から${TRIAL_DAYS}日間は無料。無料期間中にカードを登録しなければ課金されず、閲覧のみになる。1か月ごとの自動更新で、設定画面からいつでも解約できる。
- 対象業種: 第一種動物取扱業者のうち、保管（ペットホテル・トリミング・ペットシッター）、販売・ブリーダー、貸出し・展示・訓練・譲受飼養。
- 本サービスは記録・集計の支援ツールであり、法的助言ではない。法令の数値・期限・基準は、自治体・環境省の最新の案内で確認する（${ENV_TRADER_URL}）。

## 主な機能
- 個体台帳（種・性別・生年月日・マイクロチップ番号・入手先など）
- 取引・保管記録（預かり・販売・貸出し・展示・訓練・譲受）
- 日次記録（清掃・消毒・巡回確認）
- 繁殖記録と警告（犬の生涯出産回数、犬・猫の交配年齢、帝王切開時の証明書・診断書の有無）
- 定期報告の自動集計（様式第11の2の月別内訳に対応、CSV 出力、提出済みにする際は確認画面で承認する）
- 立入検査向けの出力（期間指定の CSV・印刷用表示）
- 監査ログ（作成・変更・確定を追記専用で記録）
- 記録を5年間保存できる設計

## 主要ページ
${PUBLIC_PAGES.map((p) => `- [${p.title}](${SITE_URL}${p.path === "/" ? "" : p.path})`).join("\n")}
`;
  return new Response(body, { headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "public, max-age=3600" } });
}
