import { UNKNOWN_BUILD_ID } from "./build-id";

/**
 * 新ビルド検出の判定（src/components/BuildWatcher.tsx が使う純粋な関数）。
 * 基準のビルド ID を覚え、以後それと違う値を見たら stale（新ビルドあり）にする。
 * 基準は、渡されればクライアントのバンドルに埋め込まれた ID、なければ最初に見た /api/version の値。
 * 一度 stale になったら戻らない（リロードするまで古い JS のまま）。分からない値（取得の失敗・UNKNOWN_BUILD_ID）は無視する。
 */
export type VersionTracker = {
  /** /api/version の値を渡す。戻り値は stale かどうか */
  observe(buildId: unknown): boolean;
  readonly baseline: string | null;
  readonly stale: boolean;
};

function usable(buildId: unknown): buildId is string {
  return typeof buildId === "string" && buildId !== "" && buildId !== UNKNOWN_BUILD_ID;
}

export function createVersionTracker(initialBaseline?: unknown): VersionTracker {
  let baseline: string | null = usable(initialBaseline) ? initialBaseline : null;
  let stale = false;
  return {
    observe(buildId) {
      if (!usable(buildId)) return stale;
      if (baseline === null) baseline = buildId;
      else if (buildId !== baseline) stale = true;
      return stale;
    },
    get baseline() {
      return baseline;
    },
    get stale() {
      return stale;
    },
  };
}

/** ルーターの遷移（pathname の変化）のときに読み直すかどうか。初めて描いたとき（遷移ではない）や同じ pathname では読み直さない */
export function shouldReloadOnNavigation(prevPathname: string | null, nextPathname: string | null, stale: boolean): boolean {
  return stale && prevPathname !== nextPathname;
}
