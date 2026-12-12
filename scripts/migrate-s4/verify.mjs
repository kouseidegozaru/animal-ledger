#!/usr/bin/env node
// どうぶつ台帳 S4 照合（読み取りのみ）。使い方:
//   OLD_DATABASE_URL=… NEW_DATABASE_URL=… node scripts/migrate-s4/verify.mjs [--json out.json]
// 旧は Supabase の直接接続（セッションモード）、新は PlanetScale への直接接続（Hyperdrive を通さない。§3.8）。
// 結果は全項目 PASS/FAIL と、2者照合用の digest（計画書 §6.1: 実施者と Claude Code が別セッションで実行して一致を確認）。
import { writeFileSync } from "node:fs";
import postgres from "postgres";
import { runVerify } from "./verify-lib.ts";

const oldUrl = process.env.OLD_DATABASE_URL;
const newUrl = process.env.NEW_DATABASE_URL;
if (!oldUrl || !newUrl) {
  console.error("OLD_DATABASE_URL と NEW_DATABASE_URL を設定してください");
  process.exit(2);
}
const opts = { max: 1, prepare: false, fetch_types: false, onnotice: () => {} };
const o = postgres(oldUrl, opts);
const n = postgres(newUrl, opts);
const exec = (sql) => ({ query: async (text, params = []) => Array.from(await sql.unsafe(text, params)) });
try {
  // 読み取り専用トランザクションの中で照合する（誤って書き込まないため）
  const result = await o.begin("read only", (ot) => n.begin("read only", (nt) => runVerify(exec(ot), exec(nt))));
  for (const c of result.checks) console.log(`${c.ok ? "PASS" : "FAIL"}  ${c.name}${c.ok ? "" : `  old=${JSON.stringify(c.old)} new=${JSON.stringify(c.new)}`}`);
  console.log(`\nRESULT: ${result.ok ? "ALL GREEN" : "RED"}  checks=${result.checks.length}  digest=${result.digest}`);
  const i = process.argv.indexOf("--json");
  if (i > 0 && process.argv[i + 1]) writeFileSync(process.argv[i + 1], JSON.stringify(result, null, 2));
  process.exitCode = result.ok ? 0 : 1;
} finally {
  await o.end();
  await n.end();
}
