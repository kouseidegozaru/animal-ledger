// SQL 実行の最小インターフェース。本番は postgres.js（Hyperdrive 経由）、テストは PGlite を同じ形で差し込む。
// 文字列 SQL ＋位置パラメータ（$1, $2 …）だけを使い、値はすべてパラメータで渡す（識別子は呼び出し側で許可リスト検証済み）。

export interface SqlExecutor {
  query<T = Record<string, unknown>>(text: string, params?: unknown[]): Promise<T[]>;
  /** fn 内の SQL を1つのトランザクションで実行する（例外でロールバック） */
  transaction<R>(fn: (tx: SqlExecutor) => Promise<R>): Promise<R>;
}

/** Postgres のエラーコード（postgres.js / PGlite とも .code に SQLSTATE が入る） */
export function pgErrorCode(e: unknown): string | null {
  const code = e && typeof e === "object" ? (e as { code?: unknown }).code : null;
  return typeof code === "string" ? code : null;
}

export function pgErrorMessage(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}
