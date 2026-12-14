// ビルド ID（= デプロイしたコミットの git short SHA）。新ビルド検出（/api/version と src/components/BuildWatcher.tsx）用。
// next.config.ts がビルド時に resolveBuildId() で決めて NEXT_PUBLIC_BUILD_ID に入れ、Next がサーバー・クライアントの両方の
// バンドルへ文字列として埋め込む（実行時の環境変数にも git にも依存しない。Workers では git もファイルシステムも使えない）。

/** 解決できなかったときの値。/api/version はこの値も返すが、クライアントは比較に使わない */
export const UNKNOWN_BUILD_ID = "unknown";

type Env = Record<string, string | undefined>;

/**
 * ビルド ID の解決の順番:
 * 1. NEXT_PUBLIC_BUILD_ID が明示されていればそれ（CI などで外から渡すとき）
 * 2. `git rev-parse --short HEAD`（本番は手元のチェックアウトから npx @opennextjs/cloudflare build でビルドする）
 * 3. ホスティングが渡すコミットの SHA（Workers Builds・Pages・Vercel のビルド環境は .git がないことがある）の先頭 7 文字
 * 4. どれもなければ UNKNOWN_BUILD_ID
 */
export function resolveBuildId(env: Env, gitShortSha: () => string | null): string {
  const explicit = env.NEXT_PUBLIC_BUILD_ID?.trim();
  if (explicit) return explicit;
  const git = gitShortSha()?.trim();
  if (git) return git;
  const hosted = (env.WORKERS_CI_COMMIT_SHA || env.CF_PAGES_COMMIT_SHA || env.VERCEL_GIT_COMMIT_SHA)?.trim();
  if (hosted) return hosted.slice(0, 7);
  return UNKNOWN_BUILD_ID;
}

/** 実行中のビルドの ID（ビルド時に埋め込まれた値。next.config.ts を通さない vitest などでは UNKNOWN_BUILD_ID） */
export function currentBuildId(): string {
  return process.env.NEXT_PUBLIC_BUILD_ID || UNKNOWN_BUILD_ID;
}
