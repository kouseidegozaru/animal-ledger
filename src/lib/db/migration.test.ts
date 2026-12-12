// 移行手順のリハーサル（すべてローカルの PGlite。本番データ・本番DBには触れない）。
//   旧: supabase/migrations 0001〜0004 をそのまま適用した Supabase 相当の DB（auth スキーマは最小のスタブ）
//   新: db/planetscale の 01 → データ（COPY、pg_dump/pg_restore と同じ列指定の COPY）→ 認証取り込み → 02 → 03
// を scripts/migrate-s4 の SQL で通し、照合（verify-lib）が全項目緑になること、改ざんを検出できることを確かめる。
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { beforeAll, describe, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { createTestDb, pgliteExecutor } from "../../test/pg-harness";
import { replayChangelog } from "../../../scripts/migrate-s4/replay-lib";
import { PgAccountDb, PgSystemDb } from "./pg";
import { BUSINESS_TABLES, runVerify, type Exec } from "../../../scripts/migrate-s4/verify-lib";
import { AuditAgent, type AuditEntry } from "../agents/audit";
import { hashPassword } from "../auth/password";

const root = fileURLToPath(new URL("../../../", import.meta.url));
const read = (p: string) => readFileSync(`${root}${p}`, "utf8");
/** psql のメタコマンド（\set など）を除いて PGlite で流せるようにする */
const sqlOnly = (p: string) => read(p).split("\n").filter((l) => !l.startsWith("\\")).join("\n");

const SUPABASE_STUB = `
  create role anon; create role authenticated; create role service_role;
  create schema auth;
  create table auth.users (
    id uuid primary key, email text, encrypted_password text, email_confirmed_at timestamptz,
    raw_user_meta_data jsonb default '{}'::jsonb, created_at timestamptz default now(), updated_at timestamptz default now(),
    deleted_at timestamptz, is_sso_user boolean not null default false, is_anonymous boolean not null default false, banned_until timestamptz
  );
  create table auth.identities (id uuid primary key default gen_random_uuid(), user_id uuid, provider text);
  create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  -- Supabase の既定権限（新しいテーブルは anon/authenticated にも全権限）
  alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
`;

const exec = (db: PGlite): Exec => ({ query: async <T,>(text: string, params: (string | null)[] = []) => (await db.query<T>(text, params)).rows });

let oldDb: PGlite;
let newDb: PGlite;
const ids = {
  alice: "11111111-1111-4111-8111-111111111111",
  bob: "22222222-2222-4222-8222-222222222222",
  unconfirmed: "33333333-3333-4333-8333-333333333333",
  deleted: "44444444-4444-4444-8444-444444444444",
  nopass: "55555555-5555-4555-8555-555555555555",
};

beforeAll(async () => {
  // ---------------- 旧（Supabase 相当）
  oldDb = await PGlite.create();
  await oldDb.exec(SUPABASE_STUB);
  for (const f of ["0001_init.sql", "0002_legal_alignment.sql", "0003_business_members.sql", "0004_subscriptions.sql"]) {
    await oldDb.exec(read(`supabase/migrations/${f}`));
  }
  const pw = await hashPassword("correct horse");
  await oldDb.query(
    `insert into auth.users (id, email, encrypted_password, email_confirmed_at, raw_user_meta_data, deleted_at) values
     ($1, 'Alice@Example.test', $6, now(), '{"full_name":"有子"}', null),
     ($2, 'bob@example.test', $6, now(), '{}', null),
     ($3, 'unconfirmed@example.test', $6, null, '{}', null),
     ($4, 'deleted@example.test', $6, now(), '{}', now()),
     ($5, 'nopass@example.test', '', now(), '{}', null)`,
    [ids.alice, ids.bob, ids.unconfirmed, ids.deleted, ids.nopass, pw]);
  const bizId = async (owner: string, name: string) =>
    (await oldDb.query<{ id: string }>(`insert into public.businesses (owner_id, name, business_types) values ($1, $2, '{boarding,sales}') returning id`, [owner, name])).rows[0].id;
  const A = await bizId(ids.alice, "A事業所");
  const B = await bizId(ids.bob, "B事業所");
  await oldDb.query(`insert into public.business_members (business_id, user_id, role, invited_email) values ($1, $2, 'staff', 'bob@example.test')`, [A, ids.bob]);
  await oldDb.query(`insert into public.business_invites (business_id, email, role, created_by) values ($1, 'x@example.test', 'staff', $2)`, [A, ids.alice]);
  const animal = (await oldDb.query<{ id: string }>(
    `insert into public.animals (business_id, name, species, sex, birth_date, status, issues) values ($1, 'ポチ', 'dog', 'female', '2020-01-02', 'confirmed', '[{"field":"x","message":"警告","severity":"warning"}]') returning id`, [A])).rows[0].id;
  await oldDb.query(`insert into public.animals (business_id, name, status) values ($1, null, 'draft')`, [B]);
  await oldDb.query(
    `insert into public.care_records (business_id, record_date, animal_id, counterparty_name, record_type, retain_until, status, content) values
     ($1, '2026-04-01', $2, '山田 "太郎", 改行\nあり', 'sale', '2031-04-01', 'confirmed', E'タブ\\tと\\\\バックスラッシュ')`, [A, animal]);
  await oldDb.query(`insert into public.daily_logs (business_id, log_date, cleaned, performed_by, retain_until, status) values ($1, '2026-04-02', true, '佐藤', '2031-04-02', 'confirmed')`, [A]);
  await oldDb.query(`insert into public.breeding_records (business_id, mother_id, mating_date, retain_until, status, vet_diagnosis_note, age_exception_proof) values ($1, $2, '2025-10-01', '2030-10-01', 'confirmed', '良好', true)`, [A, animal]);
  await oldDb.query(
    `insert into public.report_submissions (business_id, fiscal_year, status, summary, summary_digest, confirmed_by, confirmed_at) values ($1, 2025, 'submitted', '{"total":1}', $2, $3, now())`,
    [A, "a".repeat(64), ids.alice]);
  await oldDb.query(`insert into public.subscriptions (business_id, stripe_customer_id, status, current_period_end) values ($1, 'cus_x', 'active', '2027-01-01T00:00:00Z')`, [A]);
  const store = (db: PGlite) => ({
    latestHash: async (b: string) => (await db.query<{ entry_hash: string }>(`select entry_hash from public.audit_logs where business_id = $1 order by id desc limit 1`, [b])).rows[0]?.entry_hash ?? null,
    append: async (e: AuditEntry) => {
      await db.query(`insert into public.audit_logs (business_id, actor_id, action, entity_type, entity_id, payload, created_at, prev_hash, entry_hash)
                      values ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
        [e.business_id, e.actor_id, e.action, e.entity_type, e.entity_id, JSON.stringify(e.payload), e.created_at, e.prev_hash, e.entry_hash]);
      return { conflict: false };
    },
  });
  for (const [b, actor] of [[A, ids.alice], [A, ids.bob], [B, ids.bob], [A, ids.alice]] as const) {
    await new AuditAgent(store(oldDb)).record({ businessId: b, actorId: actor, action: "create", entityType: "animal", entityId: animal, payload: { 名前: "ポチ", n: 1.5 } });
  }

  // ---------------- 封鎖（old-fence.sql）→ 書き込みが止まること
  await oldDb.exec(sqlOnly("scripts/migrate-s4/old-fence.sql"));

  // ---------------- 新: 01 → データ → 認証取り込み → 02 → 03 → 採番位置
  const t = await createTestDb({ postData: false });
  newDb = t.db;
  for (const table of BUSINESS_TABLES) {
    const cols = (await oldDb.query<{ column_name: string }>(
      `select column_name from information_schema.columns where table_schema = 'public' and table_name = $1 order by ordinal_position`, [table])).rows
      .map((r) => `"${r.column_name}"`).join(", ");
    const out = await oldDb.query(`copy public.${table} (${cols}) to '/dev/blob'`);
    await newDb.query(`copy public.${table} (${cols}) from '/dev/blob'`, [], { blob: out.blob });
  }
  await newDb.exec(read("scripts/migrate-s4/stage-auth.sql"));
  const csv = await oldDb.query(
    `copy (select id, email, encrypted_password, email_confirmed_at, raw_user_meta_data, created_at, updated_at, deleted_at, is_sso_user, is_anonymous, banned_until from auth.users order by id) to '/dev/blob' with (format csv, header)`);
  await newDb.query(`copy _migration.auth_users from '/dev/blob' with (format csv, header)`, [], { blob: csv.blob });
  await newDb.exec(read("scripts/migrate-s4/import-auth.sql"));
  await newDb.exec("drop schema _migration cascade");
  await newDb.exec(read("db/planetscale/02-post-data.sql"));
  await newDb.exec(read("db/planetscale/03-grants.sql"));
  await newDb.exec(`select setval(pg_get_serial_sequence('public.audit_logs', 'id'), greatest(coalesce((select max(id) from public.audit_logs), 0), (select last_value from public.audit_logs_id_seq), 1), true)`);
}, 120_000);

describe("旧DBの封鎖（old-fence.sql / old-unfence.sql）", () => {
  it("封鎖中は所有者ロールでも業務テーブルに書き込めない（errcode 25006）", async () => {
    await expect(oldDb.query(`update public.animals set notes = 'x'`)).rejects.toMatchObject({ code: "25006" });
    await expect(oldDb.query(`insert into public.daily_logs (business_id, status) select id, 'draft' from public.businesses limit 1`)).rejects.toMatchObject({ code: "25006" });
    const grants = await oldDb.query(`select has_table_privilege('authenticated', 'public.animals', 'INSERT') as ins, has_table_privilege('authenticated', 'public.animals', 'SELECT') as sel`);
    expect(grants.rows[0]).toEqual({ ins: false, sel: true });
  });
});

describe("移行リハーサル（照合）", () => {
  it("全項目が緑になる", async () => {
    const r = await runVerify(exec(oldDb), exec(newDb));
    const red = r.checks.filter((c) => !c.ok);
    expect(red).toEqual([]);
    expect(r.ok).toBe(true);
    expect(r.checks.find((c) => c.name === "rows:audit_logs")?.new).toBe("4");
    expect(r.checks.find((c) => c.name === "auth:credential_count")?.new).toBe("3"); // alice, bob, unconfirmed（削除済み・パスワード無しは除外）
    expect(r.digest).toMatch(/^[0-9a-f]{64}$/);
  });

  it("2回実行しても同じ digest（2者照合の前提）", async () => {
    const a = await runVerify(exec(oldDb), exec(newDb));
    const b = await runVerify(exec(oldDb), exec(newDb));
    expect(a.digest).toBe(b.digest);
  });

  it("認証の取り込み: UUID・小文字化したメール・確認済み・accountId=userId", async () => {
    const u = await newDb.query<{ id: string; email: string; emailVerified: boolean; name: string }>(`select id::text, email, "emailVerified", name from public."user" order by id`);
    expect(u.rows.map((r) => r.id)).toEqual(Object.values(ids).sort());
    expect(u.rows.find((r) => r.id === ids.alice)).toMatchObject({ email: "alice@example.test", emailVerified: true, name: "有子" });
    expect(u.rows.find((r) => r.id === ids.unconfirmed)?.emailVerified).toBe(false);
    const acc = await newDb.query<{ userId: string; accountId: string; ok: boolean }>(
      `select "userId"::text, "accountId", password like '$2a$10$%' as ok from public.account order by "userId"`);
    expect(acc.rows.map((r) => r.userId)).toEqual([ids.alice, ids.bob, ids.unconfirmed]);
    expect(acc.rows.every((r) => r.accountId === r.userId && r.ok)).toBe(true);
  });

  it("新規の監査ログ ID は旧の最大値より大きい", async () => {
    await newDb.exec("begin; set local role al_app");
    const max = (await newDb.query<{ m: number }>(`select max(id)::int as m from public.audit_logs`)).rows[0].m;
    const b = (await newDb.query<{ id: string }>(`select id from public.businesses where owner_id = $1`, [ids.bob])).rows[0].id;
    const r = await newDb.query<{ id: number }>(
      `insert into public.audit_logs (business_id, actor_id, action, entity_type, entity_id, payload, created_at, prev_hash, entry_hash)
       values ($1, $2, 'create', 'x', 'y', '{}', now(), $3, $4) returning id::int`, [b, ids.bob, "1".repeat(64), "2".repeat(64)]);
    expect(r.rows[0].id).toBeGreaterThan(max);
    await newDb.exec("rollback");
  });

  it("差分があれば赤になる（行の改ざん・パスワードハッシュの差）", async () => {
    await newDb.exec("begin");
    try {
      await newDb.exec(`update public.daily_logs set performed_by = '別人'`);
      await newDb.exec(`update public.account set password = password || 'x' where "userId" = '${ids.bob}'`);
      const r = await runVerify(exec(oldDb), exec(newDb));
      const red = r.checks.filter((c) => !c.ok).map((c) => c.name);
      expect(red).toEqual(expect.arrayContaining(["content:daily_logs", "auth:password_hash_digest"]));
      expect(red).not.toContain("content:animals");
    } finally {
      await newDb.exec("rollback");
    }
    expect((await runVerify(exec(oldDb), exec(newDb))).ok).toBe(true);
  });

});

describe("R4 ロールバック（書き込み再開後の切り戻し: 変更記録 → 旧DBへ再生）", () => {
  it("新で行った書き込み（作成・更新・削除・監査・提出・決済・パスワード変更・新規ユーザー）を旧へ再生でき、照合が緑になる", async () => {
    await newDb.exec(read("scripts/migrate-s4/new-changelog.sql"));
    const triggers = await newDb.query<{ n: number }>(`select count(*)::int as n from pg_trigger where tgname = '_migration_changelog'`);
    expect(triggers.rows[0].n).toBe(12);
    const app = pgliteExecutor(newDb);
    const A = (await newDb.query<{ id: string }>(`select id::text from public.businesses where owner_id = $1`, [ids.alice])).rows[0].id;
    const newUser = "66666666-6666-4666-8666-666666666666";
    const newHash = await hashPassword("new password after cutover");

    // ---- 書き込み再開後の新側の操作（アプリ用ロール）
    await newDb.exec("set role al_app");
    const alice = new PgAccountDb(app, { id: ids.alice, email: "alice@example.test" });
    const s = alice.scope(A);
    const animal = await s.insertRecord("animals", { name: "切替後", species: "cat", status: "confirmed", issues: [] });
    await s.updateRecord("animals", animal, { notes: "更新" });
    await new AuditAgent(s.audit).record({ businessId: A, actorId: ids.alice, action: "create", entityType: "animal", entityId: animal, payload: { after: true } });
    await s.createInvite({ email: "later@example.test", role: "staff" });
    const bobRow = (await s.listMembers()).find((m) => m.user_id === ids.bob)!;
    await s.deleteMember(bobRow.id);
    await s.submitReport({ fiscalYear: 2026, summary: { total: 2 }, digest: "c".repeat(64) });
    await new PgSystemDb(app).upsertSubscription({ business_id: A, status: "past_due" });
    // パスワード変更（Better Auth が bcrypt で保存）と、新規ユーザーの登録→事業所作成
    await newDb.query(`update public.account set password = $1, "updatedAt" = now() where "userId" = $2`, [newHash, ids.bob]);
    await newDb.query(`insert into public."user" (id, name, email, "emailVerified", "createdAt", "updatedAt") values ($1, 'n', 'later@example.test', true, now(), now())`, [newUser]);
    await newDb.query(`insert into public.account ("accountId", "providerId", "userId", password, "updatedAt") values ($1::text, 'credential', $1::text::uuid, $2, now())`, [newUser, newHash]);
    await new PgAccountDb(app, { id: newUser, email: "later@example.test" }).createBusiness({ name: "切替後の事業所", registration_number: null, prefecture: null, business_types: [], handler_name: null });
    await newDb.exec("reset role");

    // ---- 旧 auth.users に無いユーザーがいる間は何も適用しない
    const before = (await oldDb.query<{ n: number }>(`select count(*)::int as n from public.animals`)).rows[0].n;
    const blocked = await replayChangelog(exec(newDb), exec(oldDb));
    expect(blocked.missingUsers).toEqual([newUser]);
    expect(blocked.applied).toBe(0);
    expect((await oldDb.query<{ n: number }>(`select count(*)::int as n from public.animals`)).rows[0].n).toBe(before);

    // ---- 旧 Supabase に同じ UUID のユーザーを用意してから（本番では Admin API。§10.1 #24）再生
    await oldDb.query(`insert into auth.users (id, email, encrypted_password, email_confirmed_at) values ($1, 'later@example.test', $2, now())`, [newUser, newHash]);
    await oldDb.exec("begin");
    let r: Awaited<ReturnType<typeof replayChangelog>>;
    try {
      r = await replayChangelog(exec(newDb), exec(oldDb));
      await oldDb.exec("commit");
    } catch (e) {
      await oldDb.exec("rollback");
      throw e;
    }
    expect(r.missingUsers).toEqual([]);
    expect(r.byTable).toMatchObject({ animals: 2, audit_logs: 1, business_invites: 1, business_members: 2, report_submissions: 2, subscriptions: 1, businesses: 1 });
    expect(r.passwordUpdates).toBeGreaterThanOrEqual(1);

    const v = await runVerify(exec(oldDb), exec(newDb));
    expect(v.checks.filter((c) => !c.ok)).toEqual([]);
    // 再生後も旧DBの封鎖は維持されている
    await expect(oldDb.query(`update public.animals set notes = 'x'`)).rejects.toMatchObject({ code: "25006" });
    const left = await oldDb.query<{ n: number }>(`select count(*)::int as n from pg_trigger t join pg_class c on c.oid = t.tgrelid where t.tgname = 'zz_migration_fence' and t.tgenabled = 'O'`);
    expect(left.rows[0].n).toBe(10);
  });
});

describe("旧DBの封鎖解除（R2/R3）", () => {
  it("封鎖解除（old-unfence.sql）で書き込みと権限が元に戻る", async () => {
    await oldDb.exec(sqlOnly("scripts/migrate-s4/old-unfence.sql"));
    await oldDb.query(`update public.animals set notes = notes`);
    const g = await oldDb.query(`select has_table_privilege('authenticated', 'public.animals', 'INSERT') as a, has_table_privilege('authenticated', 'public.subscriptions', 'DELETE') as s`);
    expect(g.rows[0]).toEqual({ a: true, s: true });
    const n = await oldDb.query<{ n: number }>(`select count(*)::int as n from pg_trigger where tgname = 'zz_migration_fence'`);
    expect(n.rows[0].n).toBe(0);
  });
});
