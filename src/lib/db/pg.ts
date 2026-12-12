// PlanetScale Postgres 実装（APP_BACKEND=planetscale）。RLS の代わりにアプリ層で認可する。
//
// 認可の規則（supabase/migrations の RLS ポリシーと同じ）:
//   - 事業所スコープの全 SQL に  business_id = $事業所  AND  app_has_business_access($事業所, $自分)  を付ける。
//     → 他の事業所の行は「読めない（0件）」「書けない（0件 → 例外）」。事業所 ID を取り違えても漏れない（二重の条件）。
//   - owner 限定の操作（事業所設定の変更・定期報告の提出・招待・メンバー削除）は app_is_business_owner を付ける。
//   - 監査ログの追記は actor_id = 自分 のときだけ。UPDATE/DELETE の手段は持たない（DB のトリガでも拒否）。
// 行の読み書きは to_jsonb / jsonb_populate_record を使い、PostgREST（Supabase）と同じ JSON 表現・型変換にそろえる。
import type { AuditEntry, AuditStore } from "../agents/audit";
import type { BreedingRow, BusinessRow, ReportSubmissionRow } from "../types";
import { isRole, type Role } from "../permissions";
import type { SubscriptionRow } from "../billing/queries";
import { compactRow, type SubscriptionRowInput } from "../billing/webhook";
import { pgErrorCode, type SqlExecutor } from "./sql";
import type {
  AccountDb, AppUser, BusinessInput, Filter, InviteRow, LedgerTable, ListSpec, ListTable, MemberRow, Order, ScopedDb, SystemDb,
} from "./types";

// ---------------------------------------------------------------- 列の許可リスト（識別子は SQL に直接埋め込むため、ここに無いものは拒否）
const ROW_BASE = { id: "uuid", business_id: "uuid", status: "text", issues: "jsonb", created_by: "uuid", created_at: "timestamptz", updated_at: "timestamptz" } as const;
const COLUMNS: Record<ListTable, Record<string, string>> = {
  animals: {
    ...ROW_BASE, name: "text", species: "text", breed: "text", sex: "text", birth_date: "date", microchip_no: "text",
    acquired_from: "text", acquired_on: "date", notes: "text",
  },
  care_records: {
    ...ROW_BASE, record_date: "date", animal_id: "uuid", animal_name: "text", animal_species: "text", counterparty_name: "text",
    record_type: "text", content: "text", retain_until: "date",
  },
  daily_logs: {
    ...ROW_BASE, log_date: "date", cleaned: "boolean", disinfected: "boolean", patrolled: "boolean", performed_by: "text",
    abnormality_notes: "text", retain_until: "date",
  },
  breeding_records: {
    ...ROW_BASE, mother_id: "uuid", mating_date: "date", sire_name: "text", birth_date: "date", litter_size: "integer",
    cesarean: "boolean", vet_certificate: "boolean", notes: "text", retain_until: "date", vet_diagnosis_note: "text",
    age_exception_proof: "boolean",
  },
  audit_logs: {
    id: "bigint", business_id: "uuid", actor_id: "uuid", action: "text", entity_type: "text", entity_id: "text", payload: "jsonb",
    created_at: "timestamptz", prev_hash: "text", entry_hash: "text",
  },
};
const LEDGER_TABLES: readonly LedgerTable[] = ["animals", "care_records", "daily_logs", "breeding_records"];
const BUSINESS_COLUMNS = ["name", "registration_number", "prefecture", "business_types", "handler_name"] as const;
/** アプリから値を指定させない列（スコープ・作成者・時刻は実装側で決める） */
const PROTECTED = new Set(["id", "business_id", "created_by", "created_at", "updated_at"]);

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function assertTable(t: string): asserts t is ListTable {
  if (!(t in COLUMNS)) throw new Error(`不正なテーブル名です: ${t}`);
}
function assertLedger(t: string): asserts t is LedgerTable {
  if (!(LEDGER_TABLES as readonly string[]).includes(t)) throw new Error(`不正なテーブル名です: ${t}`);
}
function colType(table: ListTable, col: string): string {
  const ty = COLUMNS[table][col];
  if (!ty) throw new Error(`不正な列名です: ${table}.${col}`);
  return ty;
}
const q = (ident: string) => `"${ident}"`;

/**
 * パラメータの積み上げ（$1, $2 … を返す）。
 * 値はすべて文字列（text）として渡し、SQL 側で型に変換する（$n::text::jsonb など）。
 * postgres.js はサーバが示した型でパラメータを直列化するため、jsonb 型の引数に JSON 文字列を渡すと二重に JSON 化され、
 * boolean 型では "false" が真になりうる。text に固定すれば、ドライバによらず値がそのまま届く。
 */
class Params {
  readonly values: (string | null)[] = [];
  add(v: unknown, cast?: string): string {
    this.values.push(v === null || v === undefined ? null : typeof v === "string" ? v : String(v));
    return `$${this.values.length}::text${cast && cast !== "text" ? `::${cast}` : ""}`;
  }
}

const rowsOf = <T>(rows: { r: unknown }[]): T[] => rows.map((x) => x.r as T);

export class PgScopedDb implements ScopedDb {
  readonly businessId: string;
  readonly audit: AuditStore;
  private readonly sql: SqlExecutor;
  private readonly userId: string;

  constructor(sql: SqlExecutor, userId: string, businessId: string) {
    this.sql = sql;
    this.userId = userId;
    this.businessId = businessId;
    this.audit = {
      latestHash: async (businessId) => {
        if (businessId !== this.businessId) throw new Error("監査ログを読み取れませんでした：事業所が一致しません");
        const p = new Params();
        const rows = await this.sql.query<{ entry_hash: string }>(
          `select t.entry_hash from public.audit_logs t where ${this.scopeWhere(p)} order by t.id desc limit 1`, p.values);
        return rows[0]?.entry_hash ?? null;
      },
      append: async (entry: AuditEntry) => {
        if (entry.business_id !== this.businessId || entry.actor_id !== this.userId) {
          throw new Error("監査ログに追記できませんでした：権限がありません");
        }
        const p = new Params();
        const cols = ["business_id", "actor_id", "action", "entity_type", "entity_id", "payload", "created_at", "prev_hash", "entry_hash"];
        const json = p.add(JSON.stringify(entry), "jsonb");
        try {
          const rows = await this.sql.query(
            `insert into public.audit_logs (${cols.map(q).join(",")})
             select ${cols.map((c) => `r.${q(c)}`).join(",")} from jsonb_populate_record(null::public.audit_logs, ${json}) r
             where ${this.accessPred(p)} and r.actor_id = ${p.add(this.userId, "uuid")}
             returning id`, p.values);
          if (rows.length === 0) throw new Error("監査ログに追記できませんでした：権限がありません");
          return { conflict: false };
        } catch (e) {
          if (pgErrorCode(e) === "23505") return { conflict: true }; // (business_id, prev_hash) の一意制約違反
          if (e instanceof Error && e.message.startsWith("監査ログ")) throw e;
          throw new Error(`監査ログに追記できませんでした：${e instanceof Error ? e.message : String(e)}`);
        }
      },
    };
  }

  /** app_has_business_access(事業所, 自分) */
  private accessPred(p: Params, fn: "app_has_business_access" | "app_is_business_owner" = "app_has_business_access"): string {
    return `public.${fn}(${p.add(this.businessId, "uuid")}, ${p.add(this.userId, "uuid")})`;
  }
  /** t.business_id = 事業所 AND 自分がメンバー */
  private scopeWhere(p: Params, fn: "app_has_business_access" | "app_is_business_owner" = "app_has_business_access"): string {
    return `t.business_id = ${p.add(this.businessId, "uuid")} and ${this.accessPred(p, fn)}`;
  }

  private filterSql(table: ListTable, p: Params, f: Filter): string {
    const ty = colType(table, f.col);
    const op = { eq: "=", gt: ">", gte: ">=", lte: "<=" }[f.op];
    if (!op) throw new Error(`不正な条件です: ${f.op}`);
    return `t.${q(f.col)} ${op} ${p.add(String(f.value), ty)}`;
  }
  private orderSql(table: ListTable, o: Order): string {
    colType(table, o.col);
    const nulls = o.nullsFirst === undefined ? "" : o.nullsFirst ? " nulls first" : " nulls last";
    return `t.${q(o.col)} ${o.ascending ? "asc" : "desc"}${nulls}`;
  }
  private selectSql(table: ListTable, columns?: string[]): string {
    if (!columns || columns.length === 0) return "to_jsonb(t)";
    return `jsonb_build_object(${columns.map((c) => (colType(table, c), `'${c}', t.${q(c)}`)).join(", ")})`;
  }

  async list<T>(table: ListTable, spec: ListSpec = {}): Promise<T[]> {
    assertTable(table);
    const p = new Params();
    const where = [this.scopeWhere(p), ...(spec.where ?? []).map((f) => this.filterSql(table, p, f))].join(" and ");
    const order = spec.order?.length ? ` order by ${spec.order.map((o) => this.orderSql(table, o)).join(", ")}` : "";
    const limit = spec.limit !== undefined ? ` limit ${p.add(Math.max(0, Math.floor(spec.limit)), "int")}` : "";
    const rows = await this.sql.query<{ r: unknown }>(
      `select ${this.selectSql(table, spec.columns)} as r from public.${q(table)} t where ${where}${order}${limit}`, p.values);
    return rowsOf<T>(rows);
  }

  async get<T>(table: LedgerTable, id: string): Promise<T | null> {
    assertLedger(table);
    if (!UUID_RE.test(id)) return null;
    const p = new Params();
    const rows = await this.sql.query<{ r: unknown }>(
      `select to_jsonb(t) as r from public.${q(table)} t where t.id = ${p.add(id, "uuid")} and ${this.scopeWhere(p)}`, p.values);
    return (rows[0]?.r as T | undefined) ?? null;
  }

  async countDrafts(table: LedgerTable): Promise<number> {
    assertLedger(table);
    const p = new Params();
    const rows = await this.sql.query<{ n: number | string }>(
      `select count(*)::int as n from public.${q(table)} t where ${this.scopeWhere(p)} and t.status = 'draft'`, p.values);
    return Number(rows[0]?.n ?? 0);
  }

  private writableColumns(table: LedgerTable, row: Record<string, unknown>): string[] {
    const cols = Object.keys(row).filter((k) => !PROTECTED.has(k) && row[k] !== undefined);
    for (const c of cols) colType(table, c);
    return cols;
  }

  async insertRecord(table: LedgerTable, row: Record<string, unknown>): Promise<string> {
    assertLedger(table);
    const cols = [...this.writableColumns(table, row), "business_id", "created_by"];
    const p = new Params();
    const json = p.add(JSON.stringify({ ...row, business_id: this.businessId, created_by: this.userId }), "jsonb");
    let rows: { id: string }[];
    try {
      rows = await this.sql.query<{ id: string }>(
        `insert into public.${q(table)} (${cols.map(q).join(",")})
         select ${cols.map((c) => `r.${q(c)}`).join(",")} from jsonb_populate_record(null::public.${q(table)}, ${json}) r
         where ${this.accessPred(p)}
         returning id::text as id`, p.values);
    } catch (e) {
      throw new Error(`保存できませんでした：${e instanceof Error ? e.message : String(e)}`);
    }
    if (!rows[0]) throw new Error("保存できませんでした：権限がありません");
    return rows[0].id;
  }

  async updateRecord(table: LedgerTable, id: string, row: Record<string, unknown>): Promise<void> {
    assertLedger(table);
    if (!UUID_RE.test(id)) throw new Error("対象の記録が見つかりません");
    const cols = this.writableColumns(table, row);
    if (cols.length === 0) return;
    const p = new Params();
    const json = p.add(JSON.stringify(row), "jsonb");
    let rows: unknown[];
    try {
      rows = await this.sql.query(
        `update public.${q(table)} t set ${cols.map((c) => `${q(c)} = r.${q(c)}`).join(", ")}
         from jsonb_populate_record(null::public.${q(table)}, ${json}) r
         where t.id = ${p.add(id, "uuid")} and ${this.scopeWhere(p)}
         returning t.id`, p.values);
    } catch (e) {
      throw new Error(`保存できませんでした：${e instanceof Error ? e.message : String(e)}`);
    }
    if (rows.length === 0) throw new Error("対象の記録が見つかりません");
  }

  async breedingInPeriod(from: string, to: string): Promise<BreedingRow[]> {
    const p = new Params();
    const f = p.add(from, "date");
    const t = p.add(to, "date");
    const rows = await this.sql.query<{ r: unknown }>(
      `select to_jsonb(t) as r from public.breeding_records t
       where ${this.scopeWhere(p)}
         and ((t.mating_date >= ${f} and t.mating_date <= ${t}) or (t.birth_date >= ${f} and t.birth_date <= ${t}))
       order by t.mating_date asc`, p.values);
    return rowsOf<BreedingRow>(rows);
  }

  async getSubmission(fiscalYear: number): Promise<ReportSubmissionRow | null> {
    const p = new Params();
    const rows = await this.sql.query<{ r: unknown }>(
      `select to_jsonb(t) as r from public.report_submissions t where ${this.scopeWhere(p)} and t.fiscal_year = ${p.add(fiscalYear, "int")}`,
      p.values);
    return (rows[0]?.r as ReportSubmissionRow | undefined) ?? null;
  }

  /** submit_report_confirmed（0003）と同じ処理を1トランザクションで行う */
  async submitReport(args: { fiscalYear: number; summary: unknown; digest: string }): Promise<void> {
    const fail = (m: string) => new Error(`定期報告を提出済みにできませんでした：${m}`);
    if (!/^[0-9a-f]{64}$/.test(args.digest) || args.summary === null || args.summary === undefined) {
      throw fail("承認された集計内容(digest)が必要です");
    }
    try {
      await this.sql.transaction(async (tx) => {
        const p0 = new Params();
        const [own] = await tx.query<{ ok: boolean }>(`select ${this.accessPred(p0, "app_is_business_owner")} as ok`, p0.values);
        if (!own?.ok) throw new Error("権限がありません（責任者のみ提出済みにできます）");
        const p = new Params();
        const b = p.add(this.businessId, "uuid");
        const y = p.add(args.fiscalYear, "int");
        const s = p.add(JSON.stringify(args.summary), "jsonb");
        const d = p.add(args.digest, "text");
        await tx.query(
          `insert into public.report_submissions (business_id, fiscal_year, status, summary, summary_digest, confirmed_by, confirmed_at)
           values (${b}, ${y}, 'draft', ${s}, ${d}, null, null)
           on conflict (business_id, fiscal_year) do update set summary = excluded.summary, summary_digest = excluded.summary_digest`,
          p.values);
        const p2 = new Params();
        await tx.query(
          `update public.report_submissions
              set status = 'submitted', summary = ${p2.add(JSON.stringify(args.summary), "jsonb")}, summary_digest = ${p2.add(args.digest, "text")},
                  confirmed_by = ${p2.add(this.userId, "uuid")}, confirmed_at = now()
            where business_id = ${p2.add(this.businessId, "uuid")} and fiscal_year = ${p2.add(args.fiscalYear, "int")}`,
          p2.values);
      });
    } catch (e) {
      throw fail(e instanceof Error ? e.message : String(e));
    }
  }

  async loadSubscription(): Promise<SubscriptionRow | null> {
    const p = new Params();
    const rows = await this.sql.query<{ r: unknown }>(
      `select jsonb_build_object('business_id', t.business_id, 'stripe_customer_id', t.stripe_customer_id,
         'stripe_subscription_id', t.stripe_subscription_id, 'status', t.status, 'trial_end', t.trial_end,
         'current_period_end', t.current_period_end) as r
       from public.subscriptions t where ${this.scopeWhere(p)}`, p.values);
    return (rows[0]?.r as SubscriptionRow | undefined) ?? null;
  }

  async updateBusiness(data: BusinessInput): Promise<void> {
    const p = new Params();
    const json = p.add(JSON.stringify(data), "jsonb");
    const cols = BUSINESS_COLUMNS.filter((c) => c in data);
    if (cols.length === 0) return;
    const b = p.add(this.businessId, "uuid");
    const rows = await this.sql.query(
      `update public.businesses t set ${cols.map((c) => `${q(c)} = r.${q(c)}`).join(", ")}
       from jsonb_populate_record(null::public.businesses, ${json}) r
       where t.id = ${b} and ${this.accessPred(p, "app_is_business_owner")}
       returning t.id`, p.values);
    if (rows.length === 0) throw new Error("権限がありません");
  }

  async listMembers(): Promise<MemberRow[]> {
    const p = new Params();
    const rows = await this.sql.query<{ r: unknown }>(
      `select jsonb_build_object('id', t.id, 'user_id', t.user_id, 'role', t.role, 'invited_email', t.invited_email, 'created_at', t.created_at) as r
       from public.business_members t where ${this.scopeWhere(p)} order by t.created_at asc`, p.values);
    return rowsOf<MemberRow>(rows);
  }

  async listPendingInvites(nowIso: string): Promise<InviteRow[]> {
    const p = new Params();
    const rows = await this.sql.query<{ r: unknown }>(
      `select jsonb_build_object('id', t.id, 'email', t.email, 'role', t.role, 'token', t.token, 'expires_at', t.expires_at) as r
       from public.business_invites t
       where ${this.scopeWhere(p, "app_is_business_owner")} and t.status = 'pending' and t.expires_at > ${p.add(nowIso, "timestamptz")}
       order by t.created_at asc`, p.values);
    return rowsOf<InviteRow>(rows);
  }

  async createInvite(args: { email: string; role: Role }): Promise<string> {
    if (!isRole(args.role)) throw new Error("権限の指定が正しくありません");
    const p = new Params();
    const rows = await this.sql.query<{ id: string }>(
      `insert into public.business_invites (business_id, email, role, created_by)
       select ${p.add(this.businessId, "uuid")}, ${p.add(args.email, "text")}, ${p.add(args.role, "text")}, ${p.add(this.userId, "uuid")}
       where ${this.accessPred(p, "app_is_business_owner")}
       returning id::text as id`, p.values);
    if (!rows[0]) throw new Error("権限がありません");
    return rows[0].id;
  }

  async revokeInvite(id: string): Promise<void> {
    if (!UUID_RE.test(id)) return;
    const p = new Params();
    // 旧実装（PostgREST の update）と同じく、該当0件でもエラーにしない
    await this.sql.query(
      `update public.business_invites t set status = 'revoked'
       where t.id = ${p.add(id, "uuid")} and t.status = 'pending' and ${this.scopeWhere(p, "app_is_business_owner")}`, p.values);
  }

  async getMember(id: string): Promise<Pick<MemberRow, "user_id" | "role"> | null> {
    if (!UUID_RE.test(id)) return null;
    const p = new Params();
    const rows = await this.sql.query<{ r: unknown }>(
      `select jsonb_build_object('user_id', t.user_id, 'role', t.role) as r from public.business_members t
       where t.id = ${p.add(id, "uuid")} and ${this.scopeWhere(p)}`, p.values);
    return (rows[0]?.r as Pick<MemberRow, "user_id" | "role"> | undefined) ?? null;
  }

  /** RLS business_members_delete と同じ: owner のみ、事業所の登録 owner は削除不可 */
  async deleteMember(id: string): Promise<void> {
    if (!UUID_RE.test(id)) return;
    const p = new Params();
    await this.sql.query(
      `delete from public.business_members t
       where t.id = ${p.add(id, "uuid")} and ${this.scopeWhere(p, "app_is_business_owner")}
         and t.user_id <> (select owner_id from public.businesses where id = t.business_id)`, p.values);
  }
}

export class PgAccountDb implements AccountDb {
  readonly user: AppUser;
  private readonly sql: SqlExecutor;

  constructor(sql: SqlExecutor, user: AppUser) {
    this.sql = sql;
    this.user = user;
  }

  scope(businessId: string): ScopedDb {
    return new PgScopedDb(this.sql, this.user.id, businessId);
  }

  async resolveBusiness(): Promise<{ business: BusinessRow | null; role: Role | null }> {
    const p = new Params();
    const rows = await this.sql.query<{ r: unknown }>(
      `select to_jsonb(t) as r from public.businesses t where public.app_has_business_access(t.id, ${p.add(this.user.id, "uuid")})
       order by t.created_at asc`, p.values);
    const list = rowsOf<BusinessRow>(rows);
    const business = list.find((b) => b.owner_id === this.user.id) ?? list[0] ?? null;
    if (!business) return { business: null, role: null };
    if (business.owner_id === this.user.id) return { business, role: "owner" };
    const p2 = new Params();
    const m = await this.sql.query<{ role: string }>(
      `select role from public.business_members where business_id = ${p2.add(business.id, "uuid")} and user_id = ${p2.add(this.user.id, "uuid")}`,
      p2.values);
    const role = m[0]?.role;
    return { business, role: isRole(role) ? role : null };
  }

  async createBusiness(data: BusinessInput): Promise<string> {
    const cols = BUSINESS_COLUMNS.filter((c) => c in data);
    const p = new Params();
    const json = p.add(JSON.stringify({ ...data, owner_id: this.user.id }), "jsonb");
    const all = [...cols, "owner_id"];
    try {
      const rows = await this.sql.query<{ id: string }>(
        `insert into public.businesses (${all.map(q).join(",")})
         select ${all.map((c) => `r.${q(c)}`).join(",")} from jsonb_populate_record(null::public.businesses, ${json}) r
         returning id::text as id`, p.values);
      return rows[0].id;
    } catch (e) {
      throw new Error(e instanceof Error ? e.message : String(e));
    }
  }

  /** accept_business_invite（0003）と同じ検査を1トランザクションで行う */
  async acceptInvite(token: string): Promise<{ businessId: string } | { error: string }> {
    if (!UUID_RE.test(token)) return { error: "招待が見つかりません" };
    class InviteError extends Error {}
    try {
      const businessId = await this.sql.transaction(async (tx) => {
        const p = new Params();
        const me = await tx.query<{ email: string | null }>(`select email from public."user" where id = ${p.add(this.user.id, "uuid")}`, p.values);
        const myEmail = me[0]?.email ?? null;
        const p2 = new Params();
        const inv = await tx.query<{ id: string; business_id: string; email: string; role: string; status: string; expired: boolean }>(
          `select id::text, business_id::text, email, role, status, (expires_at < now()) as expired
             from public.business_invites where token = ${p2.add(token, "uuid")} for update`, p2.values);
        const i = inv[0];
        if (!i) throw new InviteError("招待が見つかりません");
        if (i.status !== "pending") throw new InviteError("この招待は既に使用済みか取り消されています");
        if (i.expired) throw new InviteError("この招待は有効期限が切れています");
        if (!myEmail || i.email.trim().toLowerCase() !== myEmail.trim().toLowerCase()) {
          throw new InviteError("招待されたメールアドレスでログインしてください");
        }
        const p3 = new Params();
        await tx.query(
          `insert into public.business_members (business_id, user_id, role, invited_email)
           values (${p3.add(i.business_id, "uuid")}, ${p3.add(this.user.id, "uuid")}, ${p3.add(i.role, "text")}, ${p3.add(i.email, "text")})
           on conflict (business_id, user_id) do nothing`, p3.values);
        const p4 = new Params();
        await tx.query(`update public.business_invites set status = 'accepted' where id = ${p4.add(i.id, "uuid")}`, p4.values);
        return i.business_id;
      });
      return { businessId };
    } catch (e) {
      if (e instanceof InviteError) return { error: e.message };
      return { error: "参加できませんでした。時間をおいてもう一度お試しください" };
    }
  }
}

export class PgSystemDb implements SystemDb {
  private readonly sql: SqlExecutor;
  constructor(sql: SqlExecutor) {
    this.sql = sql;
  }

  /** PostgREST の upsert(onConflict: business_id) と同じ: 指定した列だけを挿入・更新する */
  async upsertSubscription(row: SubscriptionRowInput): Promise<void> {
    const data = compactRow(row);
    const allowed = ["business_id", "stripe_customer_id", "stripe_subscription_id", "status", "trial_end", "current_period_end"];
    const cols = Object.keys(data).filter((c) => allowed.includes(c));
    const updates = cols.filter((c) => c !== "business_id");
    const p = new Params();
    const json = p.add(JSON.stringify(data), "jsonb");
    await this.sql.query(
      `insert into public.subscriptions (${cols.map(q).join(",")})
       select ${cols.map((c) => `r.${q(c)}`).join(",")} from jsonb_populate_record(null::public.subscriptions, ${json}) r
       on conflict (business_id) do ${updates.length ? `update set ${updates.map((c) => `${q(c)} = excluded.${q(c)}`).join(", ")}` : "nothing"}`,
      p.values);
  }
}
