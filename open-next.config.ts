import { defineCloudflareConfig } from "@opennextjs/cloudflare";
import staticAssetsIncrementalCache from "@opennextjs/cloudflare/overrides/incremental-cache/static-assets-incremental-cache";

// フェーズ1検証: ビルド時にプリレンダーした出力（OGP画像・/help・/legal など）を
// Workers Static Assets から読む読み取り専用キャッシュ。ISR/revalidate は使えない（本アプリは未使用）。
export default defineCloudflareConfig({
  incrementalCache: staticAssetsIncrementalCache,
  enableCacheInterception: true,
});
