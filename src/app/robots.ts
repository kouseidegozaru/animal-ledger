import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/site";

// アプリ画面（要ログイン）と API 的なパスはクロール対象外。公開ページ（LP・法務・ログイン/登録）は許可。
const APP_PATHS = [
  "/dashboard", "/animals", "/care-records", "/daily-logs", "/breeding",
  "/reports", "/inspection", "/audit", "/settings", "/auth/",
];

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [{ userAgent: "*", allow: "/", disallow: APP_PATHS }],
    sitemap: `${SITE_URL}/sitemap.xml`,
  };
}
