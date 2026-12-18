// Better Auth（新）の結合テスト。本番と同じ経路 postgres.js → Kysely（PostgresJSDialect）→ Postgres で動かす。
// Postgres は PGlite をソケットで公開したもの（Hyperdrive の代わり）。DB スキーマは db/planetscale、
// 旧ユーザーの取り込みは scripts/migrate-s4/import-auth.sql をそのまま使う（フェーズ1プロトタイプの方式の再確認）。
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import postgres from "postgres";
import { PostgresJSDialect } from "kysely-postgres-js";
import { PGLiteSocketServer } from "@electric-sql/pglite-socket";
import { getMigrations } from "better-auth/db/migration";
import { createTestDb } from "../../test/pg-harness";
import { createAuth, type Auth } from "./better-auth";
import { hashPassword } from "./password";
import { applySetCookieHeaders, parseSetCookie } from "./cookies";
import type { MailMessage } from "../mail";

const root = fileURLToPath(new URL("../../../", import.meta.url));
const read = (p: string) => readFileSync(`${root}${p}`, "utf8");
const BASE = "https://animal-ledger.test";

const ALICE = "aaaaaaaa-0000-4000-8000-000000000001"; // 確認済み
const UNCONF = "aaaaaaaa-0000-4000-8000-000000000002"; // 未確認
const OAUTH = "aaaaaaaa-0000-4000-8000-000000000003"; // パスワード無し

let server: PGLiteSocketServer;
let sql: postgres.Sql;
let auth: Auth;
const mails: MailMessage[] = [];
const ip = { n: 0 };

function post(path: string, body: unknown, cookie?: string, fromIp?: string) {
  return auth.handler(new Request(`${BASE}/api/auth${path}`, {
    method: "POST",
    headers: { "content-type": "application/json", origin: BASE, "cf-connecting-ip": fromIp ?? `10.0.0.${++ip.n % 250}`, ...(cookie ? { cookie } : {}) },
    body: JSON.stringify(body),
  }));
}
const cookieOf = (res: Response) => res.headers.getSetCookie().map((h) => h.split(";")[0]).join("; ");
const linkOf = (m: MailMessage) => m.text.split("\n").find((l) => l.startsWith("http"))!;

beforeAll(async () => {
  const t = await createTestDb({ postData: false });
  // 旧 auth.users 相当をステージングに入れ、移行用 SQL で取り込む
  await t.db.exec(read("scripts/migrate-s4/stage-auth.sql"));
  const pw = await hashPassword("correct horse battery");
  await t.db.query(
    `insert into _migration.auth_users (id, email, encrypted_password, email_confirmed_at, raw_user_meta_data, created_at, updated_at) values
     ($1, 'Alice@Example.test', $4, now(), '{}', now(), now()),
     ($2, 'unconfirmed@example.test', $4, null, '{}', now(), now()),
     ($3, 'oauth@example.test', '', now(), '{}', now(), now())`, [ALICE, UNCONF, OAUTH, pw]);
  await t.db.exec(read("scripts/migrate-s4/import-auth.sql"));
  await t.db.exec("drop schema _migration cascade");
  await t.db.exec(read("db/planetscale/02-post-data.sql"));
  await t.db.exec(read("db/planetscale/03-grants.sql"));
  await t.asApp(); // Better Auth もアプリ用ロールの権限で動くこと

  const port = 40000 + Math.floor(Math.random() * 20000);
  server = new PGLiteSocketServer({ db: t.db, port, host: "127.0.0.1" });
  await server.start();
  sql = postgres(`postgres://postgres@127.0.0.1:${port}/postgres`, { max: 1, prepare: false, fetch_types: false, onnotice: () => {} });
  auth = createAuth({
    dialect: new PostgresJSDialect({ postgres: sql }),
    baseURL: BASE,
    secret: "test-secret-0123456789abcdef0123456789abcdef",
    mailer: async (m) => { mails.push(m); },
    disableRateLimit: true,
  });
}, 60_000);

afterAll(async () => {
  await sql?.end();
  await server?.stop();
});

describe("スキーマ", () => {
  it("db/planetscale の DDL は Better Auth の想定と差分がない", async () => {
    const { toBeCreated, toBeAdded } = await getMigrations(auth.options);
    expect(toBeCreated.map((t) => t.table)).toEqual([]);
    expect(toBeAdded.map((t) => [t.table, Object.keys(t.fields)])).toEqual([]);
  });
});

describe("移行ユーザーのログイン（パスワード変更なし）", () => {
  it("bcrypt のままログインでき、ユーザー ID は旧 UUID のまま", async () => {
    const res = await post("/sign-in/email", { email: "alice@example.test", password: "correct horse battery" });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { user: { id: string; emailVerified: boolean } };
    expect(body.user.id).toBe(ALICE);
    expect(body.user.emailVerified).toBe(true);
    const s = await auth.api.getSession({ headers: new Headers({ cookie: cookieOf(res) }) });
    expect(s?.user.id).toBe(ALICE);
  });

  it("メールアドレスの大文字小文字は区別しない", async () => {
    expect((await post("/sign-in/email", { email: "ALICE@example.TEST", password: "correct horse battery" })).status).toBe(200);
  });

  it("パスワード誤りは 401、パスワードの無いユーザー（OAuth 等）は 401", async () => {
    expect((await post("/sign-in/email", { email: "alice@example.test", password: "wrong password" })).status).toBe(401);
    expect((await post("/sign-in/email", { email: "oauth@example.test", password: "anything at all" })).status).toBe(401);
    expect((await post("/sign-in/email", { email: "nobody@example.test", password: "anything at all" })).status).toBe(401);
  });

  it("未確認ユーザーは 403 になり、確認メールが再送される", async () => {
    mails.length = 0;
    const res = await post("/sign-in/email", { email: "unconfirmed@example.test", password: "correct horse battery" });
    expect(res.status).toBe(403);
    expect(mails.map((m) => m.to)).toEqual(["unconfirmed@example.test"]);
    // リンクを開くと確認済みになり、そのままログイン状態になる
    const v = await auth.handler(new Request(linkOf(mails[0])));
    expect([200, 302]).toContain(v.status);
    const s = await auth.api.getSession({ headers: new Headers({ cookie: cookieOf(v) }) });
    expect(s?.user.id).toBe(UNCONF);
    expect(s?.user.emailVerified).toBe(true);
  });
});

describe("新規登録・パスワード再設定", () => {
  it("新規登録: UUID の ID、bcrypt（$2a$10$）で保存、確認メール → 確認後にログイン可", async () => {
    mails.length = 0;
    const res = await post("/sign-up/email", { email: "New@Example.test", password: "brand new pass", name: "new", callbackURL: "/settings?setup=1" });
    expect(res.status).toBe(200);
    const row = (await sql`select u.id::text, u.email, u."emailVerified", a.password, a."accountId" = u.id::text as same
                          from "user" u join account a on a."userId" = u.id where u.email = 'new@example.test'`)[0];
    expect(row.id).toMatch(/^[0-9a-f-]{36}$/);
    expect(row.emailVerified).toBe(false);
    expect(row.password).toMatch(/^\$2a\$10\$/);
    expect(row.same).toBe(true);
    expect((await post("/sign-in/email", { email: "new@example.test", password: "brand new pass" })).status).toBe(403);
    const link = linkOf(mails.find((m) => m.subject.includes("確認"))!);
    expect(link).toMatch(new RegExp(`^${BASE}/api/auth/verify-email\\?token=`));
    const v = await auth.handler(new Request(link));
    expect(v.status).toBe(302);
    expect(v.headers.get("location")).toBe("/settings?setup=1");
    expect((await post("/sign-in/email", { email: "new@example.test", password: "brand new pass" })).status).toBe(200);
  });

  it("8文字未満のパスワードでは登録できない", async () => {
    expect((await post("/sign-up/email", { email: "short@example.test", password: "1234567", name: "s" })).status).toBe(400);
  });

  it("パスワード再設定: メールのリンク → /reset-password?token= → 新パスワードでログイン、旧パスワードは不可、セッションは失効", async () => {
    const login = await post("/sign-in/email", { email: "alice@example.test", password: "correct horse battery" });
    const oldCookie = cookieOf(login);
    mails.length = 0;
    expect((await post("/request-password-reset", { email: "alice@example.test", redirectTo: "/reset-password" })).status).toBe(200);
    const link = linkOf(mails[0]);
    expect(link).toMatch(new RegExp(`^${BASE}/api/auth/reset-password/`));
    const r = await auth.handler(new Request(link));
    expect(r.status).toBe(302);
    const loc = new URL(r.headers.get("location")!, BASE);
    expect(loc.pathname).toBe("/reset-password");
    const token = loc.searchParams.get("token")!;
    expect((await post("/reset-password", { token, newPassword: "a different pass" })).status).toBe(200);
    expect((await post("/sign-in/email", { email: "alice@example.test", password: "a different pass" })).status).toBe(200);
    expect((await post("/sign-in/email", { email: "alice@example.test", password: "correct horse battery" })).status).toBe(401);
    expect(await auth.api.getSession({ headers: new Headers({ cookie: oldCookie }) })).toBeNull();
    const [acc] = await sql`select password from account where "userId" = ${ALICE}::uuid`;
    expect(acc.password).toMatch(/^\$2a\$10\$/); // 保存形式は bcrypt（$2a$、cost 10）のまま
    expect((await post("/reset-password", { token, newPassword: "reuse the token" })).status).toBe(400); // 使い捨て
  });

  it("未登録のメールアドレスでも再設定の応答は同じ（列挙対策）", async () => {
    mails.length = 0;
    const res = await post("/request-password-reset", { email: "nobody@example.test", redirectTo: "/reset-password" });
    expect(res.status).toBe(200);
    expect(mails).toEqual([]);
  });

  it("ログアウトでセッションが無効になる", async () => {
    const login = await post("/sign-in/email", { email: "alice@example.test", password: "a different pass" });
    const c = cookieOf(login);
    expect((await post("/sign-out", {}, c)).status).toBe(200);
    expect(await auth.api.getSession({ headers: new Headers({ cookie: c }) })).toBeNull();
  });
});

describe("レート制限（database ストレージ）", () => {
  it("同じ接続元からのログイン試行が上限を超えると 429", async () => {
    const limited = createAuth({
      dialect: new PostgresJSDialect({ postgres: sql }),
      baseURL: BASE,
      secret: "test-secret-0123456789abcdef0123456789abcdef",
      mailer: async () => {},
    });
    const statuses: number[] = [];
    for (let i = 0; i < 12; i++) {
      const res = await limited.handler(new Request(`${BASE}/api/auth/sign-in/email`, {
        method: "POST",
        headers: { "content-type": "application/json", origin: BASE, "cf-connecting-ip": "192.0.2.10" },
        body: JSON.stringify({ email: "alice@example.test", password: "wrong" }),
      }));
      statuses.push(res.status);
    }
    expect(statuses.slice(0, 10).every((s) => s === 401)).toBe(true);
    expect(statuses.slice(10)).toEqual([429, 429]);
    const [n] = await sql`select count(*)::int as n from "rateLimit"`;
    expect(n.n).toBeGreaterThan(0);
  });
});

describe("Set-Cookie の写し替え（Server Action 用）", () => {
  it("Better Auth のセッション Cookie を属性ごと cookies().set に渡せる", async () => {
    const res = await post("/sign-in/email", { email: "alice@example.test", password: "a different pass" });
    const set: { name: string; value: string; options: unknown }[] = [];
    applySetCookieHeaders(res.headers.getSetCookie(), { set: (name, value, options) => set.push({ name, value, options }) });
    const sess = set.find((c) => c.name.endsWith("better-auth.session_token"));
    expect(sess).toBeDefined();
    expect(sess!.options).toMatchObject({ httpOnly: true, path: "/", sameSite: "lax" });
    // 写した値で（＝ブラウザが次に送る Cookie で）セッションが引ける
    const s = await auth.api.getSession({ headers: new Headers({ cookie: `${sess!.name}=${encodeURIComponent(sess!.value)}` }) });
    expect(s?.user.id).toBe(ALICE);
  });

  it("parseSetCookie: Max-Age・Expires・Secure・削除用の空値", () => {
    expect(parseSetCookie("a=b%3Dc; Max-Age=60; Path=/; HttpOnly; Secure; SameSite=Lax")).toEqual({
      name: "a", value: "b=c", options: { maxAge: 60, path: "/", httpOnly: true, secure: true, sameSite: "lax" },
    });
    expect(parseSetCookie("a=; Max-Age=0")?.options.maxAge).toBe(0);
    expect(parseSetCookie("broken")).toBeNull();
  });
});
