// どうぶつ台帳 S4: R4 ロールバック用の再生（計画書 §7.4、付録B-4）。
// 新DBの _migration.changelog（new-changelog.sql）を seq 順に旧DB（Supabase）へ適用し、旧を新と同じ状態にする。
//  * 業務テーブル: 行の最終形（to_jsonb）を upsert、DELETE は削除。identity 列は OVERRIDING SYSTEM VALUE。
//    旧DBのユーザートリガ（封鎖・updated_at・owner 自動追加・監査ログの不変ガード）は、再生する1トランザクションの間だけ
//    DISABLE TRIGGER USER で止める（テーブル所有者 postgres で実行。外部キーなどのシステムトリガは止めない）。
//    コミット時には有効に戻っているので、旧DBの封鎖は維持される（解除は old-unfence.sql で別に行う）。
//  * 認証: account（credential）のパスワード変更は auth.users.encrypted_password へ（どちらも bcrypt。§3.4）、
//    メール確認は email_confirmed_at へ書き戻す。新DBで作られたユーザーが旧 auth.users に無い場合は再生せずに止める
//    （先に Supabase の Admin API 等で同じ UUID のユーザーを作る必要がある。§10.1 #24 [未確認]）。
// 呼び出し側が旧DB側のトランザクション（begin/commit）を管理する。
import { BUSINESS_TABLES, type Exec } from "./verify-lib.ts";

export interface ChangeRow {
  seq: string;
  table_name: string;
  op: "INSERT" | "UPDATE" | "DELETE";
  pk: { id: string | number };
  row: Record<string, unknown> | null;
}

export interface ReplayResult {
  applied: number;
  byTable: Record<string, number>;
  passwordUpdates: number;
  verifiedUpdates: number;
  lastSeq: string | null;
  missingUsers: string[];
}

const BIZ = new Set<string>(BUSINESS_TABLES);
const ident = (s: string) => {
  if (!/^[a-z_][a-z0-9_]*$/.test(s)) throw new Error(`unexpected identifier: ${s}`);
  return `"${s}"`;
};

export async function replayChangelog(newDb: Exec, oldDb: Exec, opts: { afterSeq?: string } = {}): Promise<ReplayResult> {
  const after = opts.afterSeq ?? "0";
  const changes = await newDb.query<ChangeRow>(
    `select seq::text as seq, table_name, op, pk, "row" from _migration.changelog where seq > $1::text::bigint order by seq`, [after]);

  // 新で作られたユーザー（または変更されたユーザー）が旧 auth.users にあるか
  const userIds = new Set<string>();
  for (const c of changes) {
    if (c.table_name === "user" && c.row) userIds.add(String(c.row.id));
    if (c.table_name === "account" && c.row) userIds.add(String(c.row.userId));
    if (c.table_name === "businesses" && c.row) userIds.add(String(c.row.owner_id));
    if (c.table_name === "business_members" && c.row) userIds.add(String(c.row.user_id));
  }
  const missingUsers: string[] = [];
  for (const id of userIds) {
    const r = await oldDb.query<{ n: number }>(`select count(*)::int as n from auth.users where id = $1::text::uuid`, [id]);
    if (Number(r[0]?.n ?? 0) === 0) missingUsers.push(id);
  }
  const result: ReplayResult = { applied: 0, byTable: {}, passwordUpdates: 0, verifiedUpdates: 0, lastSeq: changes.at(-1)?.seq ?? null, missingUsers };
  if (missingUsers.length) return result; // 何も適用しない

  const cols = new Map<string, string[]>();
  for (const t of BUSINESS_TABLES) {
    const r = await oldDb.query<{ column_name: string }>(
      `select column_name from information_schema.columns where table_schema = 'public' and table_name = $1 order by ordinal_position`, [t]);
    cols.set(t, r.map((x) => x.column_name));
    await oldDb.query(`alter table public.${ident(t)} disable trigger user`);
  }

  for (const c of changes) {
    if (BIZ.has(c.table_name)) {
      const t = c.table_name;
      if (c.op === "DELETE") {
        await oldDb.query(`delete from public.${ident(t)} where id::text = $1::text`, [String(c.pk.id)]);
      } else {
        const cs = cols.get(t)!.filter((k) => c.row && k in c.row);
        const list = cs.map(ident).join(", ");
        const updates = cs.filter((k) => k !== "id").map((k) => `${ident(k)} = excluded.${ident(k)}`).join(", ");
        await oldDb.query(
          `insert into public.${ident(t)} (${list}) overriding system value
           select ${cs.map((k) => `r.${ident(k)}`).join(", ")} from jsonb_populate_record(null::public.${ident(t)}, $1::text::jsonb) r
           on conflict (id) do ${updates ? `update set ${updates}` : "nothing"}`,
          [JSON.stringify(c.row)]);
      }
      result.byTable[t] = (result.byTable[t] ?? 0) + 1;
      result.applied++;
    } else if (c.table_name === "account" && c.row && c.row.providerId === "credential" && typeof c.row.password === "string") {
      await oldDb.query(`update auth.users set encrypted_password = $1::text, updated_at = now() where id = $2::text::uuid and encrypted_password is distinct from $1::text`,
        [c.row.password, String(c.row.userId)]);
      result.passwordUpdates++;
    } else if (c.table_name === "user" && c.row && c.row.emailVerified === true) {
      await oldDb.query(`update auth.users set email_confirmed_at = coalesce(email_confirmed_at, now()) where id = $1::text::uuid`, [String(c.row.id)]);
      result.verifiedUpdates++;
    }
  }

  for (const t of BUSINESS_TABLES) await oldDb.query(`alter table public.${ident(t)} enable trigger user`);
  return result;
}
