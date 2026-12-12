// テスト用の Postgres（PGlite = WASM 版 Postgres）。db/planetscale の 01→02→03 をそのまま流し、
// アプリ用ロール al_app に切り替えてから使う（＝本番と同じ権限で SQL が通ることも確かめる）。
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { PGlite, type Transaction } from "@electric-sql/pglite";
import type { SqlExecutor } from "../lib/db/sql";

const root = fileURLToPath(new URL("../../", import.meta.url));
export const schemaFile = (name: string) => readFileSync(`${root}db/planetscale/${name}`, "utf8");

export function pgliteExecutor(db: PGlite | Transaction): SqlExecutor {
  return {
    async query<T>(text: string, params: unknown[] = []) {
      const r = await db.query<T>(text, params);
      return r.rows;
    },
    async transaction<R>(fn: (tx: SqlExecutor) => Promise<R>) {
      if (!("transaction" in db)) throw new Error("nested transaction is not supported in tests");
      return (db as PGlite).transaction((tx) => fn(pgliteExecutor(tx)));
    },
  };
}

/** スキーマ適用済みの PGlite。asApp() で al_app ロールに切り替える */
export async function createTestDb(opts: { postData?: boolean } = {}) {
  const db = await PGlite.create();
  await db.exec(`create role al_app nologin;`);
  await db.exec(schemaFile("01-schema.sql"));
  if (opts.postData !== false) {
    await db.exec(schemaFile("02-post-data.sql"));
    await db.exec(schemaFile("03-grants.sql"));
  }
  return {
    db,
    exec: pgliteExecutor(db),
    asApp: () => db.exec("set role al_app"),
    asAdmin: () => db.exec("reset role"),
  };
}

let seq = 0;
/** Better Auth の user 行（テスト用）を作って id を返す */
export async function insertUser(exec: SqlExecutor, email: string, opts: { id?: string; verified?: boolean } = {}): Promise<string> {
  seq++;
  const rows = await exec.query<{ id: string }>(
    `insert into public."user" (id, name, email, "emailVerified", "createdAt", "updatedAt")
     values (coalesce($1::uuid, gen_random_uuid()), $2, $3, $4, now(), now()) returning id::text as id`,
    [opts.id ?? null, `user${seq}`, email, opts.verified ?? true]);
  return rows[0].id;
}
