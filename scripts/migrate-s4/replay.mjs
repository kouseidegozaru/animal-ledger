#!/usr/bin/env node
// R4 ロールバック: 新DBの変更記録を旧DBへ再生する（ユーザーの判断後にだけ実行。計画書 §7.4）。
//   OLD_DATABASE_URL=… NEW_DATABASE_URL=… CONFIRM=yes node scripts/migrate-s4/replay.mjs [--after-seq N] [--dry-run]
// 旧DB側は1トランザクション。途中で失敗したらすべて取り消す。--dry-run は最後にロールバックして件数だけ表示する。
// 終わったら verify.mjs で新旧の照合が全項目緑になることを確認してから、経路を旧へ戻し old-unfence.sql を流す。
import postgres from "postgres";
import { replayChangelog } from "./replay-lib.ts";

const oldUrl = process.env.OLD_DATABASE_URL;
const newUrl = process.env.NEW_DATABASE_URL;
const dry = process.argv.includes("--dry-run");
const i = process.argv.indexOf("--after-seq");
const afterSeq = i > 0 ? process.argv[i + 1] : undefined;
if (!oldUrl || !newUrl) { console.error("OLD_DATABASE_URL と NEW_DATABASE_URL を設定してください"); process.exit(2); }
if (!dry && process.env.CONFIRM !== "yes") { console.error("旧DBを書き換えます。CONFIRM=yes を付けて実行してください（確認だけなら --dry-run）"); process.exit(3); }
const opts = { max: 1, prepare: false, fetch_types: false, onnotice: () => {} };
const o = postgres(oldUrl, opts);
const n = postgres(newUrl, opts);
const exec = (sql) => ({ query: async (text, params = []) => Array.from(await sql.unsafe(text, params)) });
class DryRun extends Error {}
try {
  let result;
  try {
    await o.begin(async (ot) => {
      result = await n.begin("read only", (nt) => replayChangelog(exec(nt), exec(ot), { afterSeq }));
      if (result.missingUsers.length) throw new Error(`旧 auth.users に無いユーザーが ${result.missingUsers.length} 件あります。先に旧 Supabase に同じ UUID で作成してください:\n${result.missingUsers.join("\n")}`);
      if (dry) throw new DryRun();
    });
  } catch (e) {
    if (!(e instanceof DryRun)) throw e;
  }
  console.log(JSON.stringify({ dryRun: dry, ...result }, null, 2));
} finally {
  await o.end();
  await n.end();
}
