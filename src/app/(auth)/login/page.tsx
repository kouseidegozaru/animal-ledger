import type { Metadata } from "next";
import Link from "next/link";
import { login } from "../actions";
import { supabaseEnv } from "@/lib/supabase/env";

export const metadata: Metadata = {
  title: "ログイン",
  description: "どうぶつ台帳（動物取扱業の法定台帳アプリ）にログインします。",
  alternates: { canonical: "/login" },
};

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string; info?: string }> }) {
  const { error, info } = await searchParams;
  return (
    <div className="auth">
      <h1 style={{ textAlign: "center", marginBottom: "1rem" }}>🐾 どうぶつ台帳</h1>
      <div className="card">
        <h1>ログイン</h1>
        {!supabaseEnv() && <div className="notice danger">Supabase の環境変数が未設定です（.env.example を参照）。</div>}
        {error && <div className="notice danger">{error}</div>}
        {info && <div className="notice ok">{info}</div>}
        <form action={login}>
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
        <p className="muted">はじめての方は <Link href="/signup">新規登録</Link></p>
      </div>
    </div>
  );
}
