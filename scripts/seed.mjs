#!/usr/bin/env node
// 架空のサンプルデータ投入スクリプト（PlanetScale Postgres / ローカルの Postgres）。
//   必須環境変数: DATABASE_URL（db/planetscale の 01→02→03 を適用済みの DB。業務テーブルに書ける権限で接続する）
//   任意: SEED_DEMO_EMAIL（既定 demo@animal-ledger.example）, SEED_DEMO_PASSWORD（未設定なら生成して表示）
//   実行: pnpm seed   （Node 22.18+ / 24 の型ストリップ機能で .ts を直接読み込む）
// デモユーザーは Better Auth の user / account（credential）に、アプリと同じ形式（bcrypt）のパスワードで作る（メール確認済み）。
// 冪等: デモユーザーの事業所に個体が既にあれば何もしない。
// 注意: audit_logs は追記専用のため、シード後にやり直す場合は新しい DB／ユーザーを使うこと。
import { randomBytes } from "node:crypto";
import { AuditAgent } from "../src/lib/agents/audit.ts";
import { hashPassword } from "../src/lib/auth/password.ts";
import { todayJst } from "../src/lib/dates.ts";
import { createPostgres } from "../src/lib/db/postgres.ts";
import { buildSampleData } from "./seed-data.ts";

const url = process.env.DATABASE_URL;
if (!url) {
  console.error("DATABASE_URL を環境変数に設定してください（.env.example 参照）。");
  process.exit(1);
}
const sql = createPostgres(url, { max: 1 });

const email = (process.env.SEED_DEMO_EMAIL || "demo@animal-ledger.example").toLowerCase();
let password = process.env.SEED_DEMO_PASSWORD;
let generated = false;
if (!password) {
  password = randomBytes(12).toString("base64url");
  generated = true;
}

/** jsonb_populate_record で行を挿入して id を返す（アプリの src/lib/db/pg.ts と同じ JSON → 型変換。
    $1 は ::text::jsonb と二段でキャストする（pg.ts の Params と同じ理由：ドライバによらず値がそのまま届く。
    ::jsonb だけだと PGlite 経由で「cannot call populate_composite on a scalar」になる） */
async function insertJson(table, row) {
  const cols = Object.keys(row).filter((k) => row[k] !== undefined);
  const list = cols.map((c) => `"${c}"`).join(",");
  const rows = await sql.unsafe(
    `insert into public.${table} (${list})
     select ${cols.map((c) => `r."${c}"`).join(",")} from jsonb_populate_record(null::public.${table}, $1::text::jsonb) r
     returning id::text as id`,
    [JSON.stringify(row)]);
  return rows[0].id;
}

try {
  // --- デモユーザー
  let userId = (await sql`select id::text as id from public."user" where email = ${email}`)[0]?.id;
  if (!userId) {
    const hash = await hashPassword(password);
    userId = await sql.begin(async (tx) => {
      const [u] = await tx`insert into public."user" (name, email, "emailVerified") values (${email.split("@")[0]}, ${email}, true) returning id::text as id`;
      await tx`insert into public."account" ("accountId", "providerId", "userId", password, "updatedAt")
               values (${u.id}, 'credential', ${u.id}::uuid, ${hash}, now())`;
      return u.id;
    });
    console.log(`デモユーザーを作成: ${email}`);
    if (generated) console.log(`  パスワード（今回のみ表示）: ${password}`);
  } else {
    console.log(`既存のデモユーザーを使用: ${email}（パスワードは変更しません）`);
  }

  // --- 事業所
  const sample = buildSampleData(todayJst());
  let businessId = (await sql`select id::text as id from public.businesses where owner_id = ${userId}::uuid order by created_at limit 1`)[0]?.id;
  if (!businessId) businessId = await insertJson("businesses", { ...sample.business, owner_id: userId });
  const [{ n }] = await sql`select count(*)::int as n from public.animals where business_id = ${businessId}::uuid`;
  if (n > 0) {
    console.log("サンプルは投入済みです。何もしません。");
  } else {
    // --- 監査ログ（アプリと同じ AuditAgent でハッシュ連鎖を作る）
    const audit = new AuditAgent({
      async latestHash(bid) {
        const rows = await sql`select entry_hash from public.audit_logs where business_id = ${bid}::uuid order by id desc limit 1`;
        return rows[0]?.entry_hash ?? null;
      },
      async append(entry) {
        try {
          await insertJson("audit_logs", entry);
          return { conflict: false };
        } catch (e) {
          if (e?.code === "23505") return { conflict: true }; // (business_id, prev_hash) の一意制約違反
          throw e;
        }
      },
    });
    const log = (action, entityType, id, payload = {}) =>
      audit.record({ businessId, actorId: userId, action, entityType, entityId: id, payload });

    async function insertRows(table, entityType, rows) {
      const ids = [];
      for (const r of rows) {
        const id = await insertJson(table, { ...r, business_id: businessId, created_by: userId });
        ids.push(id);
        await log("create", entityType, id, { status: r.status, seeded: true });
        if (r.status === "confirmed") await log("confirm", entityType, id, { status: "confirmed", seeded: true });
      }
      return ids;
    }

    await log("create", "business", businessId, { seeded: true });

    const animalIds = await insertRows("animals", "animal", sample.animals.map(({ key, ...row }) => row));
    const idByKey = Object.fromEntries(sample.animals.map((a, i) => [a.key, animalIds[i]]));

    await insertRows("care_records", "care_record", sample.care.map(({ animalKey, ...row }) => ({ ...row, animal_id: animalKey ? idByKey[animalKey] : null })));
    await insertRows("daily_logs", "daily_log", sample.daily);
    await insertRows("breeding_records", "breeding_record", sample.breeding.map(({ motherKey, ...row }) => ({ ...row, mother_id: idByKey[motherKey] })));

    console.log(`投入完了: 個体${sample.animals.length} / 取引${sample.care.length} / 日次${sample.daily.length} / 繁殖${sample.breeding.length}`);
  }
} catch (e) {
  console.error(`シードに失敗: ${e instanceof Error ? e.message : String(e)}`);
  process.exitCode = 1;
} finally {
  await sql.end({ timeout: 5 });
}
