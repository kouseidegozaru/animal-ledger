#!/usr/bin/env node
// 架空のサンプルデータ投入スクリプト。
//   必須環境変数: NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY
//   任意: SEED_DEMO_EMAIL（既定 demo@animal-ledger.example）, SEED_DEMO_PASSWORD（未設定なら生成して表示）
//   実行: pnpm seed   （Node 22.18+ / 24 の型ストリップ機能で .ts を直接読み込む）
// 冪等: デモユーザーの事業所に個体が既にあれば何もしない。
// 注意: audit_logs は追記専用のため、シード後にやり直す場合は新しい Supabase プロジェクト/ユーザーを使うこと。
import { randomBytes } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { AuditAgent } from "../src/lib/agents/audit.ts";
import { todayJst } from "../src/lib/dates.ts";
import { buildSampleData } from "./seed-data.ts";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !serviceKey) {
  console.error("NEXT_PUBLIC_SUPABASE_URL と SUPABASE_SERVICE_ROLE_KEY を環境変数に設定してください（.env.example 参照）。");
  process.exit(1);
}
const admin = createClient(url, serviceKey, { auth: { autoRefreshToken: false, persistSession: false } });

const email = process.env.SEED_DEMO_EMAIL || "demo@animal-ledger.example";
let password = process.env.SEED_DEMO_PASSWORD;
let generated = false;
if (!password) {
  password = randomBytes(12).toString("base64url");
  generated = true;
}

function check(error, what) {
  if (error) {
    console.error(`${what} に失敗: ${error.message}`);
    process.exit(1);
  }
}

// --- デモユーザー
let userId;
const created = await admin.auth.admin.createUser({ email, password, email_confirm: true });
if (created.data?.user) {
  userId = created.data.user.id;
  console.log(`デモユーザーを作成: ${email}`);
  if (generated) console.log(`  パスワード（今回のみ表示）: ${password}`);
} else {
  // 既に存在する場合は探す
  let page = 1;
  while (!userId) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 200 });
    check(error, "ユーザー一覧の取得");
    userId = data.users.find((u) => u.email === email)?.id;
    if (!userId && data.users.length < 200) break;
    page++;
  }
  if (!userId) check(created.error, "デモユーザーの作成");
  console.log(`既存のデモユーザーを使用: ${email}（パスワードは変更しません）`);
}

// --- 事業所
const sample = buildSampleData(todayJst());
let { data: business } = await admin.from("businesses").select("*").eq("owner_id", userId).maybeSingle();
if (!business) {
  const ins = await admin.from("businesses").insert({ ...sample.business, owner_id: userId }).select("*").single();
  check(ins.error, "事業所の作成");
  business = ins.data;
}
const { count } = await admin.from("animals").select("id", { count: "exact", head: true }).eq("business_id", business.id);
if (count && count > 0) {
  console.log("サンプルは投入済みです。何もしません。");
  process.exit(0);
}

// --- 監査ログ（アプリと同じ AuditAgent でハッシュ連鎖を作る）
const audit = new AuditAgent({
  async latestHash(businessId) {
    const { data, error } = await admin.from("audit_logs").select("entry_hash").eq("business_id", businessId).order("id", { ascending: false }).limit(1).maybeSingle();
    check(error, "監査ログの読み取り");
    return data?.entry_hash ?? null;
  },
  async append(entry) {
    const { error } = await admin.from("audit_logs").insert(entry);
    if (error?.code === "23505") return { conflict: true };
    check(error, "監査ログの追記");
    return { conflict: false };
  },
});
const log = async (action, entityType, id, payload = {}) =>
  audit.record({ businessId: business.id, actorId: userId, action, entityType, entityId: id, payload });

async function insertRows(table, entityType, rows) {
  const { data, error } = await admin.from(table).insert(rows.map((r) => ({ ...r, business_id: business.id, created_by: userId }))).select("id,status");
  check(error, `${table} の投入`);
  for (const r of data) {
    await log("create", entityType, r.id, { status: r.status, seeded: true });
    if (r.status === "confirmed") await log("confirm", entityType, r.id, { status: "confirmed", seeded: true });
  }
  return data;
}

await log("create", "business", business.id, { seeded: true });

const animalRows = sample.animals.map(({ key, ...row }) => row);
const insertedAnimals = await insertRows("animals", "animal", animalRows);
const idByKey = Object.fromEntries(sample.animals.map((a, i) => [a.key, insertedAnimals[i].id]));

await insertRows("care_records", "care_record", sample.care.map(({ animalKey, ...row }) => ({ ...row, animal_id: animalKey ? idByKey[animalKey] : null })));
await insertRows("daily_logs", "daily_log", sample.daily);
await insertRows("breeding_records", "breeding_record", sample.breeding.map(({ motherKey, ...row }) => ({ ...row, mother_id: idByKey[motherKey] })));

console.log(`投入完了: 個体${sample.animals.length} / 取引${sample.care.length} / 日次${sample.daily.length} / 繁殖${sample.breeding.length}`);
