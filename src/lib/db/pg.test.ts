// PlanetScale 実装（アプリ層の認可）のテスト。RLS が担っていた「他人のデータが見えない・書けない」を、
// 本番と同じスキーマ（db/planetscale）・同じ権限（al_app）の Postgres（PGlite）で確かめる。
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PGLiteSocketServer } from "@electric-sql/pglite-socket";
import { createPostgres, postgresExecutor, type Pg } from "./postgres";
import { createTestDb, insertUser } from "../../test/pg-harness";
import { PgAccountDb, PgSystemDb } from "./pg";
import type { SqlExecutor } from "./sql";
import { AuditAgent, verifyChain, type AuditEntry } from "../agents/audit";
import type { AnimalRow, AuditRow, BusinessRow, CareRecordRow } from "../types";
import { buildTables, combinedCsv, loadInspectionData } from "../ledger/inspection";
import type { LedgerContext } from "../ledger/context";

const biz = (name: string) => ({ name, registration_number: null, prefecture: "東京都", business_types: ["boarding" as const], handler_name: null });

for (const driver of ["PGlite", "postgres.js"] as const) {
describe(`ドライバ: ${driver}`, () => {
  let server: PGLiteSocketServer | undefined;
  let pg: Pg | undefined;
  let exec: SqlExecutor;
  let t: Awaited<ReturnType<typeof createTestDb>>;
  const U: Record<"alice" | "bob" | "carol" | "dave", { id: string; email: string }> = {} as never;
  const acct = (k: keyof typeof U) => new PgAccountDb(exec, U[k]);
  let A: string; // alice の事業所
  let B: string; // bob の事業所
  let animalA: string;
  let animalB: string;

  beforeAll(async () => {
    t = await createTestDb();
    exec = t.exec;
    if (driver === "postgres.js") {
      // 本番と同じドライバ（postgres.js）で、ソケット公開した PGlite に接続する
      const port = 40000 + Math.floor(Math.random() * 20000);
      server = new PGLiteSocketServer({ db: t.db, port, host: "127.0.0.1" });
      await server.start();
      pg = createPostgres(`postgres://postgres@127.0.0.1:${port}/postgres`, { max: 1 });
      exec = postgresExecutor(pg);
    }
    await t.asApp(); // 以降はすべてアプリ用ロール al_app の権限で実行
    expect((await exec.query<{ u: string }>("select current_user as u"))[0].u).toBe("al_app");
    for (const k of ["alice", "bob", "carol", "dave"] as const) {
      const email = `${k}@example.test`;
      U[k] = { id: await insertUser(exec, email), email };
    }
    A = await acct("alice").createBusiness(biz("A事業所"));
    B = await acct("bob").createBusiness(biz("B事業所"));
    animalA = await acct("alice").scope(A).insertRecord("animals", { name: "ポチ", species: "dog", sex: "female", status: "confirmed", issues: [] });
    animalB = await acct("bob").scope(B).insertRecord("animals", { name: "タマ", species: "cat", status: "draft", issues: [{ field: "sex", message: "未入力", severity: "warning" }] });
    // carol を A の staff として招待 → 受諾
    await acct("alice").scope(A).createInvite({ email: U.carol.email.toUpperCase(), role: "staff" });
    const [inv] = await exec.query<{ token: string }>(`select token::text from business_invites where business_id = $1::uuid`, [A]);
    const r = await acct("carol").acceptInvite(inv.token);
    expect(r).toEqual({ businessId: A });
  }, 60_000);

  afterAll(async () => {
    await pg?.end();
    await server?.stop();
  });

  describe("事業所の解決（requireUser / requireLedger の元）", () => {
    it("owner は自分の事業所、招待された staff は参加先、どこにも属さない人は null", async () => {
      const a = await acct("alice").resolveBusiness();
      expect([a.business?.id, a.role]).toEqual([A, "owner"]);
      const c = await acct("carol").resolveBusiness();
      expect([c.business?.id, c.role]).toEqual([A, "staff"]);
      const b = await acct("bob").resolveBusiness();
      expect([b.business?.id, b.role]).toEqual([B, "owner"]);
      expect(await acct("dave").resolveBusiness()).toEqual({ business: null, role: null });
    });

    it("新規事業所の owner は business_members に自動で入る（トリガ）", async () => {
      const m = await acct("bob").scope(B).listMembers();
      expect(m.map((x) => [x.user_id, x.role])).toEqual([[U.bob.id, "owner"]]);
    });
  });

  describe("他人のデータが見えない（読み取り）", () => {
    it("他の事業所のスコープでは一覧も件数も 0", async () => {
      const s = acct("bob").scope(A); // bob が A の事業所 ID を指定しても
      expect(await s.list("animals")).toEqual([]);
      expect(await s.list("care_records")).toEqual([]);
      expect(await s.list("audit_logs")).toEqual([]);
      expect(await s.countDrafts("animals")).toBe(0);
      expect(await s.listMembers()).toEqual([]);
      expect(await s.listPendingInvites(new Date().toISOString())).toEqual([]);
      expect(await s.loadSubscription()).toBeNull();
      expect(await s.getSubmission(2026)).toBeNull();
      expect(await s.breedingInPeriod("2000-01-01", "2100-12-31")).toEqual([]);
      expect(await s.getMember((await acct("alice").scope(A).listMembers())[0].id)).toBeNull();
    });

    it("自分の事業所のスコープで他事業所の行 ID を指定しても取れない", async () => {
      expect(await acct("bob").scope(B).get("animals", animalA)).toBeNull();
      expect(await acct("alice").scope(A).get("animals", animalB)).toBeNull();
      expect((await acct("alice").scope(A).list<AnimalRow>("animals")).map((a) => a.id)).toEqual([animalA]);
    });

    it("どこにも属さない人はどの事業所も見えない", async () => {
      const s = acct("dave").scope(A);
      expect(await s.list("animals")).toEqual([]);
      expect(await s.get("animals", animalA)).toBeNull();
    });

    it("staff は自事業所の台帳を読めるが、招待一覧（owner 限定）は見えない", async () => {
      const s = acct("carol").scope(A);
      expect((await s.list<AnimalRow>("animals")).map((a) => a.id)).toEqual([animalA]);
      expect(await s.listPendingInvites(new Date().toISOString())).toEqual([]);
      await acct("alice").scope(A).createInvite({ email: "someone@example.test", role: "staff" });
      expect((await acct("alice").scope(A).listPendingInvites(new Date().toISOString())).length).toBe(1);
      expect(await s.listPendingInvites(new Date().toISOString())).toEqual([]);
    });
  });

  describe("他人のデータを書き換えられない（書き込み）", () => {
    it("他の事業所への新規作成は拒否", async () => {
      await expect(acct("bob").scope(A).insertRecord("animals", { name: "侵入", status: "draft", issues: [] })).rejects.toThrow(/権限がありません/);
      await expect(acct("dave").scope(A).insertRecord("daily_logs", { status: "draft", issues: [] })).rejects.toThrow(/権限がありません/);
    });

    it("他の事業所の行の更新は拒否され、内容も変わらない", async () => {
      await expect(acct("bob").scope(B).updateRecord("animals", animalA, { name: "改ざん" })).rejects.toThrow(/見つかりません/);
      await expect(acct("bob").scope(A).updateRecord("animals", animalA, { name: "改ざん" })).rejects.toThrow(/見つかりません/);
      const a = await acct("alice").scope(A).get<AnimalRow>("animals", animalA);
      expect(a?.name).toBe("ポチ");
    });

    it("行の business_id / id / created_by は書き換えられない（保護列）", async () => {
      const s = acct("alice").scope(A);
      await s.updateRecord("animals", animalA, { business_id: B, id: animalB, created_by: U.bob.id, notes: "メモ" });
      const a = await s.get<AnimalRow & { created_by: string }>("animals", animalA);
      expect([a?.business_id, a?.id, a?.created_by, a?.notes]).toEqual([A, animalA, U.alice.id, "メモ"]);
      const id = await s.insertRecord("animals", { business_id: B, created_by: U.bob.id, status: "draft", issues: [] });
      const n = await s.get<AnimalRow & { created_by: string }>("animals", id);
      expect([n?.business_id, n?.created_by]).toEqual([A, U.alice.id]);
    });

    it("監査ログ: 他の事業所への追記、他人になりすました追記は拒否", async () => {
      const entry = (business_id: string, actor_id: string): AuditEntry => ({
        business_id, actor_id, action: "create", entity_type: "animal", entity_id: "x", payload: {},
        created_at: new Date().toISOString(), prev_hash: "0".repeat(64), entry_hash: "f".repeat(64),
      });
      await expect(acct("bob").scope(A).audit.append(entry(A, U.bob.id))).rejects.toThrow(/権限がありません/);
      await expect(acct("alice").scope(A).audit.append(entry(A, U.bob.id))).rejects.toThrow(/権限がありません/);
      await expect(acct("bob").scope(A).audit.latestHash(B)).rejects.toThrow();
    });

    it("staff は owner 限定の操作ができない（事業所設定・招待・提出・メンバー削除）", async () => {
      const s = acct("carol").scope(A);
      await expect(s.updateBusiness(biz("乗っ取り"))).rejects.toThrow(/権限がありません/);
      await expect(s.createInvite({ email: "x@example.test", role: "owner" })).rejects.toThrow(/権限がありません/);
      await expect(s.submitReport({ fiscalYear: 2025, summary: { x: 1 }, digest: "a".repeat(64) })).rejects.toThrow(/責任者のみ/);
      const members = await acct("alice").scope(A).listMembers();
      const ownerRow = members.find((m) => m.user_id === U.alice.id)!;
      await s.deleteMember(ownerRow.id);
      expect((await acct("alice").scope(A).listMembers()).length).toBe(members.length);
      expect((await acct("alice").resolveBusiness()).business?.name).toBe("A事業所");
    });

    it("他の事業所の設定は変更できない", async () => {
      await expect(acct("bob").scope(A).updateBusiness(biz("乗っ取り"))).rejects.toThrow(/権限がありません/);
      await acct("alice").scope(A).updateBusiness({ ...biz("A事業所"), business_types: ["boarding", "sales"] });
      const r = await acct("alice").resolveBusiness();
      expect((r.business as BusinessRow).business_types).toEqual(["boarding", "sales"]);
    });

    it("1ユーザー=1事業所（owner_id の一意制約）", async () => {
      await expect(acct("alice").createBusiness(biz("二つ目"))).rejects.toThrow();
    });
  });

  describe("招待・メンバー", () => {
    it("招待されたメールアドレス以外では受諾できない／使用済み・期限切れは不可", async () => {
      const s = acct("bob").scope(B);
      await s.createInvite({ email: "carol@example.test", role: "staff" });
      const [inv] = await exec.query<{ token: string }>(`select token::text from business_invites where business_id = $1::uuid and status = 'pending'`, [B]);
      expect(await acct("dave").acceptInvite(inv.token)).toEqual({ error: "招待されたメールアドレスでログインしてください" });
      expect(await acct("dave").scope(B).list("animals")).toEqual([]);
      expect(await acct("carol").acceptInvite(inv.token)).toEqual({ businessId: B });
      expect(await acct("carol").acceptInvite(inv.token)).toEqual({ error: "この招待は既に使用済みか取り消されています" });
      expect(await acct("carol").acceptInvite("00000000-0000-4000-8000-000000000000")).toEqual({ error: "招待が見つかりません" });
      await s.createInvite({ email: "dave@example.test", role: "staff" });
      await t.asAdmin();
      await exec.query(`update business_invites set expires_at = now() - interval '1 minute' where business_id = $1::uuid and status = 'pending'`, [B]);
      await t.asApp();
      const [exp] = await exec.query<{ token: string }>(`select token::text from business_invites where business_id = $1::uuid and status = 'pending'`, [B]);
      expect(await acct("dave").acceptInvite(exp.token)).toEqual({ error: "この招待は有効期限が切れています" });
    });

    it("招待の取り消しは owner のみ・自事業所のみ", async () => {
      const id = await acct("alice").scope(A).createInvite({ email: "revoke@example.test", role: "staff" });
      await acct("bob").scope(B).revokeInvite(id); // 他事業所: 何も起きない
      await acct("carol").scope(A).revokeInvite(id); // staff: 何も起きない
      expect((await acct("alice").scope(A).listPendingInvites(new Date().toISOString())).some((i) => i.id === id)).toBe(true);
      await acct("alice").scope(A).revokeInvite(id);
      expect((await acct("alice").scope(A).listPendingInvites(new Date().toISOString())).some((i) => i.id === id)).toBe(false);
    });

    it("owner はメンバーを削除でき、削除された人は事業所を見られなくなる", async () => {
      const s = acct("bob").scope(B);
      const carolRow = (await s.listMembers()).find((m) => m.user_id === U.carol.id)!;
      expect(await acct("carol").scope(B).list("animals")).not.toEqual([]);
      await acct("alice").scope(A).deleteMember(carolRow.id); // 他事業所の owner からは消せない
      expect((await s.listMembers()).some((m) => m.user_id === U.carol.id)).toBe(true);
      await s.deleteMember(carolRow.id);
      expect(await acct("carol").scope(B).list("animals")).toEqual([]);
      expect(await acct("carol").scope(B).get("animals", animalB)).toBeNull();
    });
  });

  describe("定期報告の提出・監査ログ（不変ガード）", () => {
    it("owner は提出済みにでき、提出済みは変更できない", async () => {
      const s = acct("alice").scope(A);
      await s.submitReport({ fiscalYear: 2025, summary: { total: 3 }, digest: "b".repeat(64) });
      const sub = await s.getSubmission(2025);
      expect([sub?.status, sub?.confirmed_by, sub?.summary_digest]).toEqual(["submitted", U.alice.id, "b".repeat(64)]);
      await expect(s.submitReport({ fiscalYear: 2025, summary: { total: 4 }, digest: "c".repeat(64) })).rejects.toThrow(/提出済み/);
      await expect(s.submitReport({ fiscalYear: 2024, summary: { total: 1 }, digest: "short" })).rejects.toThrow(/digest/);
      expect(await acct("bob").scope(A).getSubmission(2025)).toBeNull();
    });

    it("AuditAgent で追記した連鎖が検証でき、UPDATE/DELETE/TRUNCATE はできない", async () => {
      const s = acct("alice").scope(A);
      const agent = new AuditAgent(s.audit);
      for (let i = 0; i < 3; i++) {
        await agent.record({ businessId: A, actorId: U.alice.id, action: "update", entityType: "animal", entityId: animalA, payload: { i, 日本語: "✓" } });
      }
      const rows = await s.list<AuditRow>("audit_logs", { order: [{ col: "id", ascending: true }] });
      expect(rows.length).toBe(3);
      expect(typeof rows[0].id).toBe("number");
      expect(verifyChain(rows, true).ok).toBe(true);
      await expect(exec.query(`update audit_logs set payload = '{}'::jsonb`)).rejects.toThrow();
      await expect(exec.query(`delete from audit_logs`)).rejects.toThrow();
      await expect(exec.query(`truncate audit_logs`)).rejects.toThrow();
      // 所有者（管理ロール）でもトリガで拒否される
      await t.asAdmin();
      await expect(exec.query(`update audit_logs set payload = '{}'::jsonb`)).rejects.toThrow(/追記専用/);
      await t.asApp();
    });

    it("同じ prev_hash からの2本目は conflict として返る（AuditAgent が再試行する）", async () => {
      const s = acct("alice").scope(A);
      const prev = await s.audit.latestHash(A);
      const e = (h: string): AuditEntry => ({
        business_id: A, actor_id: U.alice.id, action: "create", entity_type: "x", entity_id: "1", payload: {},
        created_at: new Date().toISOString(), prev_hash: prev!, entry_hash: h,
      });
      expect(await s.audit.append(e("d".repeat(64)))).toEqual({ conflict: false });
      expect(await s.audit.append(e("e".repeat(64)))).toEqual({ conflict: true });
    });

    it("確定行の必須項目欠落は CHECK で拒否", async () => {
      await expect(acct("alice").scope(A).insertRecord("animals", { status: "confirmed", issues: [] })).rejects.toThrow(/保存できませんでした/);
    });
  });

  describe("Supabase（PostgREST）と同じ JSON 表現・絞り込み", () => {
    it("日付は YYYY-MM-DD、日時は ISO 文字列、jsonb・配列はそのまま", async () => {
      const s = acct("alice").scope(A);
      const id = await s.insertRecord("care_records", {
        record_date: "2026-04-01", animal_id: animalA, counterparty_name: "山田", record_type: "sale", retain_until: "2031-04-01",
        status: "confirmed", issues: [{ field: "content", message: "空", severity: "warning" }],
      });
      const r = await s.get<CareRecordRow>("care_records", id);
      expect(r?.record_date).toBe("2026-04-01");
      expect(r?.issues).toEqual([{ field: "content", message: "空", severity: "warning" }]);
      expect(r?.created_at).toMatch(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d+)?\+00:00$/);
      expect(new Date(r!.created_at).getTime()).not.toBeNaN();
    });

    it("where / order（nulls first）/ limit / columns", async () => {
      const s = acct("alice").scope(A);
      await s.insertRecord("daily_logs", { log_date: null, status: "draft", issues: [] });
      await s.insertRecord("daily_logs", { log_date: "2026-05-01", performed_by: "A", retain_until: "2031-05-01", status: "confirmed", issues: [] });
      await s.insertRecord("daily_logs", { log_date: "2026-05-03", performed_by: "B", retain_until: "2031-05-03", status: "confirmed", issues: [] });
      const all = await s.list<{ log_date: string | null }>("daily_logs", { order: [{ col: "log_date", ascending: false, nullsFirst: true }] });
      expect(all.map((l) => l.log_date)).toEqual([null, "2026-05-03", "2026-05-01"]);
      const ranged = await s.list<{ log_date: string }>("daily_logs", {
        where: [{ col: "log_date", op: "gte", value: "2026-05-02" }, { col: "status", op: "eq", value: "confirmed" }],
      });
      expect(ranged.map((l) => l.log_date)).toEqual(["2026-05-03"]);
      expect(await s.list("daily_logs", { order: [{ col: "created_at", ascending: false }], limit: 2 })).toHaveLength(2);
      const cols = await s.list<Record<string, unknown>>("animals", { columns: ["id", "name"] });
      expect(Object.keys(cols[0]).sort()).toEqual(["id", "name"]);
      expect(await s.countDrafts("daily_logs")).toBe(1);
    });

    it("立入出力（5種の台帳を並列取得 → CSV）が他事業所の行を含まない", async () => {
      const data = await loadInspectionData({ db: acct("alice").scope(A) } as unknown as LedgerContext, "2000-01-01", "2100-12-31");
      expect(data.animals.length).toBeGreaterThan(0);
      expect(data.care.length).toBeGreaterThan(0);
      expect(data.daily.length).toBeGreaterThan(0);
      expect(data.audit.length).toBeGreaterThan(0);
      for (const rows of [data.animals, data.care, data.daily, data.breeding, data.audit]) {
        expect(rows.every((r) => r.business_id === A)).toBe(true);
      }
      const csv = combinedCsv(data, buildTables(data));
      expect(csv).toContain("ポチ");
      expect(csv).not.toContain("タマ"); // B 事業所の個体
      const other = await loadInspectionData({ db: acct("bob").scope(A) } as unknown as LedgerContext, "2000-01-01", "2100-12-31");
      expect([other.animals, other.care, other.daily, other.breeding, other.audit].every((r) => r.length === 0)).toBe(true);
    });

    it("許可リストに無いテーブル・列・演算子は拒否（SQL インジェクション対策）", async () => {
      const s = acct("alice").scope(A);
      await expect(s.list("animals", { where: [{ col: "name; drop table animals", op: "eq", value: "x" }] })).rejects.toThrow(/不正な列名/);
      await expect(s.list("businesses" as never)).rejects.toThrow(/不正なテーブル名/);
      await expect(s.list("animals", { order: [{ col: "password", ascending: true }] })).rejects.toThrow(/不正な列名/);
      await expect(s.insertRecord("animals", { "x\" = 1; --": 1 })).rejects.toThrow(/不正な列名/);
      // 値はパラメータで渡るので、記号を含んでも単なる文字列として比較される
      expect(await s.list("animals", { where: [{ col: "name", op: "eq", value: "' or '1'='1" }] })).toEqual([]);
    });
  });

  describe("Stripe Webhook の upsert（PostgREST の upsert と同じ挙動）", () => {
    it("指定した列だけを挿入・更新し、null の項目は既存値を消さない", async () => {
      const sys = new PgSystemDb(exec);
      await sys.upsertSubscription({ business_id: A, stripe_customer_id: "cus_1", stripe_subscription_id: "sub_1" });
      await sys.upsertSubscription({ business_id: A, stripe_customer_id: "cus_1", stripe_subscription_id: "sub_1", status: "active", trial_end: null, current_period_end: "2027-01-01T00:00:00.000Z" });
      await sys.upsertSubscription({ business_id: A, stripe_customer_id: "cus_1", stripe_subscription_id: null });
      const sub = await acct("alice").scope(A).loadSubscription();
      expect(sub).toMatchObject({ business_id: A, stripe_customer_id: "cus_1", stripe_subscription_id: "sub_1", status: "active", trial_end: null });
      expect(new Date(sub!.current_period_end!).toISOString()).toBe("2027-01-01T00:00:00.000Z");
      expect(await acct("carol").scope(A).loadSubscription()).not.toBeNull();
      expect(await acct("bob").scope(A).loadSubscription()).toBeNull();
    });
  });
});
}
