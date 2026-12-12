import type { Metadata } from "next";
import Link from "next/link";
import { login } from "../actions";
import { redirect } from "next/navigation";
import { supabaseEnv } from "@/lib/supabase/env";
import { isPlanetScale } from "@/lib/backend";
import { getSessionUser } from "@/lib/auth/server";
import { MaintenanceBanner } from "@/components/MaintenanceBanner";

export const metadata: Metadata = {
  title: "ログイン",
  description: "動物取扱業の法定台帳アプリ「どうぶつ台帳」のログインページです。",
  alternates: { canonical: "/login" },
};

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string; info?: string; next?: string }> }) {
  const { error, info, next } = await searchParams;
  const safeNext = next && /^\/invite\/[0-9a-fA-F-]{36}$/.test(next) ? next : null;
  const ps = isPlanetScale();
  // 新バックエンドでは proxy は Cookie の有無しか見ないため、ログイン済みの判定（→ ダッシュボードへ）はここで行う
  if (ps && (await getSessionUser())) redirect(safeNext ?? "/dashboard");
  return (
    <div className="auth">
      <h1 style={{ textAlign: "center", marginBottom: "1rem" }}>🐾 どうぶつ台帳</h1>
      <div className="card">
        <h1>ログイン</h1>
        {!ps && !supabaseEnv() && <div className="notice danger">Supabase の環境変数が未設定です（.env.example を参照）。</div>}
        <MaintenanceBanner />
        {error && <div className="notice danger">{error}</div>}
        {info && <div className="notice ok">{info}</div>}
        <form action={login}>
          {safeNext && <input type="hidden" name="next" value={safeNext} />}
          <div className="field">
            <label htmlFor="email">メールアドレス</label>
            <input id="email" name="email" type="email" autoComplete="email" required />
          </div>
          <div className="field">
            <label htmlFor="password">パスワード</label>
            <input id="password" name="password" type="password" autoComplete="current-password" required />
          </div>
          <button className="btn" type="submit">ログイン</button>
        </form>
        {ps && <p className="muted"><Link href="/forgot-password">パスワードをお忘れの方</Link></p>}
        <p className="muted">はじめての方は <Link href={safeNext ? `/signup?next=${encodeURIComponent(safeNext)}` : "/signup"}>新規登録</Link></p>
      </div>
    </div>
  );
}
