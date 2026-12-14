import type { Metadata, Viewport } from "next";
import "./globals.css";
import { BuildWatcher } from "@/components/BuildWatcher";
import GoogleAnalytics from "@/components/GoogleAnalytics";
import { SiteFooter } from "@/components/SiteFooter";
import { SITE_DESCRIPTION, SITE_NAME, SITE_TAGLINE, SITE_URL } from "@/lib/site";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: { default: `${SITE_NAME} | ${SITE_TAGLINE}`, template: `%s | ${SITE_NAME}` },
  description: SITE_DESCRIPTION,
  keywords: ["動物取扱業 台帳", "ペットホテル 台帳", "繁殖記録", "定期報告", "第一種動物取扱業"],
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
        <SiteFooter />
        {/* 新しいビルドが出たら次の画面遷移で読み直す（何も描かない） */}
        <BuildWatcher />
      </body>
    </html>
  );
}
