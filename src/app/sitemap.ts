import type { MetadataRoute } from "next";
import { PUBLIC_PAGES, SITE_URL } from "@/lib/site";

/** 公開ページのみ。アプリ画面（要ログイン）は含めない */
export default function sitemap(): MetadataRoute.Sitemap {
  return PUBLIC_PAGES.map((p) => ({
    url: `${SITE_URL}${p.path === "/" ? "" : p.path}`,
    changeFrequency: p.path.startsWith("/legal") ? "yearly" : "monthly",
    priority: p.path === "/" ? 1 : p.path === "/signup" ? 0.8 : 0.5,
  }));
}
