// PlanetScale Postgres への接続（APP_BACKEND=planetscale のときだけ使う）。
//  * Workers では Hyperdrive バインディング HYPERDRIVE の接続文字列を使う（Hyperdrive 側でクエリキャッシュを無効化しておくこと）。
//  * ローカル開発・移行作業では DATABASE_URL を使う。
//  * Workers では I/O オブジェクトをリクエスト間で共有できないため、クライアントはリクエストごとに作る（React cache で1リクエスト1つ）。
import { cache } from "react";
import { after } from "next/server";
import { getCloudflareContext } from "@opennextjs/cloudflare";
import type { SqlExecutor } from "./sql";
import { createPostgres, postgresExecutor, type Pg } from "./postgres";

async function connectionString(): Promise<string> {
  try {
    const { env } = await getCloudflareContext({ async: true });
    const hd = (env as unknown as { HYPERDRIVE?: { connectionString?: string } }).HYPERDRIVE;
    if (hd?.connectionString) return hd.connectionString;
  } catch {
    // Workers 外（next dev / テスト）では Cloudflare コンテキストが無い
  }
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("APP_BACKEND=planetscale ですが、Hyperdrive バインディング HYPERDRIVE も DATABASE_URL もありません");
  return url;
}

/**
 * リクエスト単位の postgres.js クライアント。応答を返し終えたら接続を閉じる（after = Workers の waitUntil）。
 * 閉じないと接続が idle_timeout まで残り、接続上限（Hyperdrive・PlanetScale の max_connections）を圧迫する。
 */
export const getPostgres = cache(async (): Promise<Pg> => {
  const sql = createPostgres(await connectionString());
  try {
    after(() => sql.end({ timeout: 5 }));
  } catch {
    // リクエスト外（スクリプト等）では after を使えない。呼び出し側で end する
  }
  return sql;
});

export const getExecutor = cache(async (): Promise<SqlExecutor> => postgresExecutor(await getPostgres()));
