// サイト共通の定数（公開ページ・メタデータ・法務ページで共有）

export const SITE_NAME = "どうぶつ台帳";
export const DEFAULT_SITE_URL = "https://animal-ledger.app";
/** サイトURL。NEXT_PUBLIC_SITE_URL を正とし、未設定時は https://animal-ledger.app（末尾スラッシュなし） */
export const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || DEFAULT_SITE_URL).replace(/\/+$/, "");

export const SITE_TAGLINE = "第一種動物取扱業者のための法定台帳";
export const SITE_DESCRIPTION =
  "動物取扱業 台帳アプリ。ペットホテル・販売・ブリーダー向けに、取引・保管記録、日次記録、繁殖記録、定期報告（様式第11の2）の自動集計、立入検査用の出力までをひとつの台帳で管理。記録は5年間保存。月額980円、30日間無料。";

export const OPERATOR = {
  name: "どうぶつ台帳運営事務局",
  email: "support@animal-ledger.app",
  disclosure: "請求があれば遅滞なく開示します",
} as const;

export const PRICE_LABEL = "月額980円（税込）";
export const TRIAL_DAYS = 30;
export const ENV_TRADER_URL = "https://www.env.go.jp/nature/dobutsu/aigo/1_law/trader.html";

export const LEGAL_DOCS = [
  { slug: "terms", title: "利用規約" },
  { slug: "privacy", title: "プライバシーポリシー" },
  { slug: "tokushoho", title: "特定商取引法に基づく表記" },
] as const;
export type LegalSlug = (typeof LEGAL_DOCS)[number]["slug"];

/** sitemap・llms.txt に載せる公開ページ */
export const PUBLIC_PAGES = [
  { path: "/", title: "どうぶつ台帳 トップ" },
  { path: "/signup", title: "新規登録（30日間無料）" },
  { path: "/help", title: "ヘルプ（使い方・よくある質問）" },
  { path: "/login", title: "ログイン" },
  { path: "/legal/terms", title: "利用規約" },
  { path: "/legal/privacy", title: "プライバシーポリシー" },
  { path: "/legal/tokushoho", title: "特定商取引法に基づく表記" },
] as const;
