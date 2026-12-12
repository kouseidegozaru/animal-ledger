// postgres.js のクライアント作成と SqlExecutor への適合（Cloudflare 依存なし。テストからも使う）。
// Hyperdrive はトランザクション単位でプールするため、名前付きプリペアドステートメントは使わない（prepare: false）。
import postgres from "postgres";
import type { SqlExecutor } from "./sql";

export type Pg = postgres.Sql<Record<string, never>>;

export function createPostgres(url: string, opts: { max?: number } = {}): Pg {
  return postgres(url, {
    prepare: false,
    fetch_types: false,
    max: opts.max ?? 5,
    idle_timeout: 20,
    connect_timeout: 10,
    // 日時の JSON 表記を Supabase（UTC）と揃える。Hyperdrive が起動パラメータを転送しない場合に備え、
    // DB 側の既定も UTC にしておく（scripts/migrate-s4/00-roles.sql.template の ALTER DATABASE … SET timezone）。
    connection: { TimeZone: "UTC" },
    onnotice: () => {},
  });
}

export function postgresExecutor(sql: Pg | postgres.TransactionSql<Record<string, never>>): SqlExecutor {
  return {
    async query<T>(text: string, params: unknown[] = []) {
      const rows = await sql.unsafe(text, params as postgres.ParameterOrJSON<never>[]);
      return Array.from(rows) as T[];
    },
    async transaction<R>(fn: (tx: SqlExecutor) => Promise<R>) {
      const r = await (sql as Pg).begin((tx) => fn(postgresExecutor(tx)));
      return r as R;
    },
  };
}
