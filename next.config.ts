import { execSync } from "node:child_process";
import type { NextConfig } from "next";
import { resolveBuildId } from "./src/lib/build-id";

/** ビルド時（この設定の評価時）だけに呼ぶ。実行時（Workers）には git もファイルシステムもない */
function gitShortSha(): string | null {
  try {
    return execSync("git rev-parse --short HEAD", { stdio: ["ignore", "pipe", "ignore"] }).toString();
  } catch {
    return null;
  }
}

// 新ビルド検出（/api/version・src/components/BuildWatcher.tsx）のビルド ID。ビルド時に決めて NEXT_PUBLIC_BUILD_ID に入れ、
// Next がサーバー・クライアントの両方のバンドルへ文字列として埋め込む
const buildId = resolveBuildId(process.env, gitShortSha);
process.env.NEXT_PUBLIC_BUILD_ID = buildId;

const nextConfig: NextConfig = {
  env: { NEXT_PUBLIC_BUILD_ID: buildId },
};

export default nextConfig;
