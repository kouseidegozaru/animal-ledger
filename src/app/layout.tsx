import type { Metadata, Viewport } from "next";
import Link from "next/link";
import "./globals.css";
import GoogleAnalytics from "@/components/GoogleAnalytics";
import { LEGAL_DOCS, OPERATOR, SITE_DESCRIPTION, SITE_NAME, SITE_TAGLINE, SITE_URL } from "@/lib/site";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: { default: `${SITE_NAME} | ${SITE_TAGLINE}`, template: `%s | ${SITE_NAME}` },
  description: SITE_DESCRIPTION,
  keywords: ["動物取扱業 台帳", "ペットホテル 台帳", "繁殖台帳", "定期報告", "第一種動物取扱業"],
  applicationName: SITE_NAME,
  openGraph: {
    type: "website", locale: "ja_JP", siteName: SITE_NAME, url: "/",
    title: `${SITE_NAME} | ${SITE_TAGLINE}`, description: SITE_DESCRIPTION,
  },
  twitter: { card: "summary_large_image", title: `${SITE_NAME} | ${SITE_TAGLINE}`, description: SITE_DESCRIPTION },
  verification: { google: ["G_Yub_kl5MY1IVLYNnaxGWgZyuvr7apQpjvk0nH-meE", "843fJFH8xqB57yw0xZpnerd4CAWAs8LEKNGvbWocxA0"] },
};
export const viewport: Viewport = { width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ja">
      <body>
        <GoogleAnalytics />
        {children}
        <footer className="footer">
          <p>
            本サービスは記録・集計の支援ツールであり、法的助言ではありません。法令の数値・期限・基準（保存年限5年、定期報告の期限5月30日、犬の生涯出産回数の上限6回など）は、
            最終確認を必ず自治体・環境省の最新案内で行ってください。
          </p>
          <nav className="footer-links no-print" aria-label="法務・ヘルプ">
            <Link href="/help">ヘルプ</Link>
            {LEGAL_DOCS.map((d) => (
              <Link key={d.slug} href={`/legal/${d.slug}`}>{d.title}</Link>
            ))}
          </nav>
          <p className="no-print">運営: {OPERATOR.name} ／ どうぶつ台帳 v0.1</p>
        </footer>
      </body>
    </html>
  );
}
