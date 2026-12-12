// どうぶつ台帳 S4: 旧（Supabase）と新（PlanetScale）の照合（計画書 §6.2、§6.4、付録A）。読み取りのみ。
// 出力にはハッシュ値・メールアドレスなどの値そのものを含めない（件数と、値から作ったダイジェストだけ）。
// Node の型ストリップで直接実行できるよう、型以外の import は .ts の拡張子付き・parameter property 不使用。
import { createHash } from "node:crypto";
import { verifyChain, type AuditEntry } from "../../src/lib/agents/audit.ts";

export interface Exec {
  /** params は位置パラメータ（$1…）。値は text として渡し、SQL 側で型変換する */
  query<T = Record<string, unknown>>(text: string, params?: (string | null)[]): Promise<T[]>;
}

export const BUSINESS_TABLES = [
  "businesses", "animals", "care_records", "daily_logs", "breeding_records", "audit_logs",
  "report_submissions", "business_members", "business_invites", "subscriptions",
] as const;

/** 新旧で同じセッション設定にする（行のテキスト表現を揃えるため。計画書 §6.2） */
export const SESSION_SETUP = [
  "set timezone = 'UTC'",
  "set datestyle = 'ISO, YMD'",
  "set extra_float_digits = 3",
  "set intervalstyle = 'postgres'",
];

export interface Check {
  name: string;
  ok: boolean;
  old?: unknown;
  new?: unknown;
  note?: string;
}

const ident = (s: string) => {
  if (!/^[a-z_][a-z0-9_]*$/.test(s)) throw new Error(`unexpected identifier: ${s}`);
  return `"${s}"`;
};

async function one<T>(e: Exec, sql: string): Promise<T> {
  const rows = await e.query<T>(sql);
  return rows[0];
}

async function columnsOf(e: Exec, table: string): Promise<string[]> {
  const rows = await e.query<{ column_name: string }>(
    `select column_name from information_schema.columns where table_schema = 'public' and table_name = '${table}' order by ordinal_position`);
  return rows.map((r) => r.column_name);
}

/** 行数と内容ダイジェスト（旧の列順で row(...)::text を作り、主キー順に連結して md5） */
function tableDigestSql(table: string, cols: string[]): string {
  const row = `row(${cols.map((c) => `t.${ident(c)}`).join(", ")})::text`;
  return `select count(*)::bigint::text as n, md5(coalesce(string_agg(md5(${row}), '' order by t.id), '')) as digest from public.${ident(table)} t`;
}

export async function runVerify(oldDb: Exec, newDb: Exec): Promise<{ ok: boolean; checks: Check[]; digest: string }> {
  for (const s of SESSION_SETUP) {
    await oldDb.query(s);
    await newDb.query(s);
  }
  const checks: Check[] = [];
  const same = (name: string, o: unknown, n: unknown, note?: string) =>
    checks.push({ name, ok: JSON.stringify(o) === JSON.stringify(n), old: o, new: n, ...(note ? { note } : {}) });

  // ---- A-1/A-2/A-4: テーブルごとの列・行数・内容
  for (const t of BUSINESS_TABLES) {
    const oc = await columnsOf(oldDb, t);
    const nc = await columnsOf(newDb, t);
    same(`columns:${t}`, oc, nc);
    if (oc.length === 0) continue;
    const o = await one<{ n: string; digest: string }>(oldDb, tableDigestSql(t, oc));
    const n = await one<{ n: string; digest: string }>(newDb, tableDigestSql(t, oc));
    same(`rows:${t}`, o.n, n.n);
    same(`content:${t}`, o.digest, n.digest);
  }

  // ---- 認証ユーザー（A-7）: 件数・ID 集合・パスワードハッシュ・確認済み・メール
  const idsOld = await one<{ n: string; d: string }>(oldDb, `select count(*)::text as n, md5(coalesce(string_agg(id::text, ',' order by id), '')) as d from auth.users`);
  const idsNew = await one<{ n: string; d: string }>(newDb, `select count(*)::text as n, md5(coalesce(string_agg(id::text, ',' order by id), '')) as d from public."user"`);
  same("auth:user_count", idsOld.n, idsNew.n);
  same("auth:user_id_set", idsOld.d, idsNew.d);
  const credOld = await one<{ n: string; d: string }>(oldDb,
    `select count(*)::text as n, md5(coalesce(string_agg(id::text || ':' || encrypted_password, ',' order by id), '')) as d from auth.users
      where coalesce(encrypted_password, '') <> '' and deleted_at is null and not coalesce(is_anonymous, false)
        and (banned_until is null or banned_until <= now())`);
  const credNew = await one<{ n: string; d: string }>(newDb,
    `select count(*)::text as n, md5(coalesce(string_agg("userId"::text || ':' || "password", ',' order by "userId"), '')) as d
       from public."account" where "providerId" = 'credential' and "accountId" = "userId"::text`);
  same("auth:credential_count", credOld.n, credNew.n);
  same("auth:password_hash_digest", credOld.d, credNew.d, "bcrypt ハッシュを加工せずに移したか（値は出さずダイジェストのみ）");
  const badAccount = await one<{ n: string }>(newDb,
    `select count(*)::text as n from public."account" where "providerId" = 'credential' and "accountId" <> "userId"::text`);
  same("auth:account_id_equals_user_id", "0", badAccount.n);
  const verOld = await one<{ d: string; n: string }>(oldDb,
    `select md5(coalesce(string_agg(id::text || ':' || (email_confirmed_at is not null)::text, ',' order by id), '')) as d,
            count(*) filter (where email_confirmed_at is not null)::text as n from auth.users`);
  const verNew = await one<{ d: string; n: string }>(newDb,
    `select md5(coalesce(string_agg(id::text || ':' || "emailVerified"::text, ',' order by id), '')) as d,
            count(*) filter (where "emailVerified")::text as n from public."user"`);
  same("auth:email_verified", verOld, verNew);
  const mailOld = await one<{ d: string }>(oldDb,
    `select md5(coalesce(string_agg(id::text || ':' || lower(btrim(email)), ',' order by id), '')) as d from auth.users where email is not null`);
  const mailNew = await one<{ d: string }>(newDb,
    `select md5(coalesce(string_agg(id::text || ':' || email, ',' order by id), '')) as d from public."user" where email not like '%@no-email.invalid'`);
  same("auth:email", mailOld.d, mailNew.d);

  // ---- 業務不変条件（§6.4）
  // (1) 監査ログのハッシュ連鎖を新DBで全件再計算
  const audit = await newDb.query<{ r: AuditEntry & { id: number } }>(`select to_jsonb(t) as r from public.audit_logs t order by t.business_id, t.id`);
  const byBiz = new Map<string, AuditEntry[]>();
  for (const { r } of audit) byBiz.set(r.business_id, [...(byBiz.get(r.business_id) ?? []), r]);
  let broken = 0;
  for (const entries of byBiz.values()) if (!verifyChain(entries, true).ok) broken++;
  checks.push({ name: "invariant:audit_chain", ok: broken === 0, new: { businesses: byBiz.size, entries: audit.length, broken } });
  // (2) 提出済み定期報告の件数と digest
  const subSql = `select count(*)::text as n, md5(coalesce(string_agg(business_id::text || ':' || fiscal_year || ':' || summary_digest, ',' order by business_id, fiscal_year), '')) as d
                    from public.report_submissions where status = 'submitted'`;
  same("invariant:submitted_reports", await one(oldDb, subSql), await one(newDb, subSql));
  // (3) 確定記録の件数（テーブル別）、(5) retain_until の分布
  for (const t of ["animals", "care_records", "daily_logs", "breeding_records"]) {
    const c = `select count(*)::text as n from public.${ident(t)} where status = 'confirmed'`;
    same(`invariant:confirmed:${t}`, await one(oldDb, c), await one(newDb, c));
    if (t !== "animals") {
      const r = `select md5(coalesce(string_agg(y || ':' || n, ',' order by y), '')) as d from
                   (select coalesce(extract(year from retain_until)::text, 'null') as y, count(*)::text as n from public.${ident(t)} group by 1) x`;
      same(`invariant:retain_until:${t}`, await one(oldDb, r), await one(newDb, r));
    }
  }
  // (4) owner / member が新ユーザー表に存在（孤児0）
  const orphan = await one<{ n: string }>(newDb,
    `select ((select count(*) from public.businesses b where not exists (select 1 from public."user" u where u.id = b.owner_id))
          + (select count(*) from public.business_members m where not exists (select 1 from public."user" u where u.id = m.user_id)))::text as n`);
  same("invariant:no_orphan_owner_member", "0", orphan.n);

  // ---- A-3: identity の採番位置（新規の監査ログ ID が旧の最大値より大きくなること）
  const seq = await one<{ ok: boolean }>(newDb,
    `select coalesce((select max(id) from public.audit_logs), 0) < (select case when is_called then last_value + 1 else last_value end from public.audit_logs_id_seq) as ok`);
  checks.push({ name: "sequence:audit_logs_id", ok: !!seq.ok });

  // ---- 封鎖トリガが新DBに持ち込まれていない（§3.3）
  const fence = await one<{ n: string }>(newDb, `select count(*)::text as n from pg_trigger where tgname like 'zz_migration_fence%'`);
  same("fence_trigger_absent_on_new", "0", fence.n);

  const ok = checks.every((c) => c.ok);
  const digest = createHash("sha256").update(JSON.stringify(checks)).digest("hex");
  return { ok, checks, digest };
}
