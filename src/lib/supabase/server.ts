import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { requireSupabaseEnv } from "./env";

/** リクエスト単位の Supabase クライアント（呼ばれた時に生成。ビルド時には生成されない） */
export async function createClient() {
  // cookies() を先に呼ぶ: リクエスト依存＝動的ルートとして扱われ、ビルド時の prerender で env 検証に到達しない
  const cookieStore = await cookies();
  const { url, anonKey } = requireSupabaseEnv();
  return createServerClient(url, anonKey, {
    cookies: {
      getAll: () => cookieStore.getAll(),
      setAll: (list) => {
        try {
          for (const { name, value, options } of list) cookieStore.set(name, value, options);
        } catch {
          // Server Component からの呼び出しでは cookie を書けない。proxy がセッションを更新するので無視してよい
        }
      },
    },
  });
}
