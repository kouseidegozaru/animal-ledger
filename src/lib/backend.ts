// DB＋認証の接続先の切り替え（インフラ移行 S4）。
//   APP_BACKEND=supabase    … 旧: Supabase（PostgREST + RLS + Supabase Auth）。既定値
//   APP_BACKEND=planetscale … 新: PlanetScale Postgres（Hyperdrive 経由）+ Better Auth
// DB と認証は同じ夜に一緒に切り替える（ユーザー ID と認可が両者にまたがるため、片方だけの切替はできない）。
// 不明な値は旧（supabase）に倒す。実行時に読むので、切替・切り戻しは Worker の変数変更＋再デプロイだけで済む（再ビルド不要）。

export type AppBackend = "supabase" | "planetscale";

export function appBackend(env: Record<string, string | undefined> = process.env): AppBackend {
  return env.APP_BACKEND?.trim().toLowerCase() === "planetscale" ? "planetscale" : "supabase";
}

export const isPlanetScale = (): boolean => appBackend() === "planetscale";
