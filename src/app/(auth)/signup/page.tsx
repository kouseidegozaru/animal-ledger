import type { Metadata } from "next";
import Link from "next/link";
import { signup } from "../actions";

export const metadata: Metadata = {
  title: "新規登録（30日間無料）",
  description: "どうぶつ台帳の新規登録。ペットホテル・販売・ブリーダー向けの動物取扱業 台帳を、登録日から30日間無料でお試しいただけます。カード未登録なら課金されません。",
  alternates: { canonical: "/signup" },
};

export default async function SignupPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  return (
    <div className="auth">
      <h1 style={{ textAlign: "center", marginBottom: "1rem" }}>🐾 どうぶつ台帳</h1>
      <div className="card">
        <h1>新規登録</h1>
        {error && <div className="notice danger">{error}</div>}
        <form action={signup}>
          <div className="field">
            <label htmlFor="email">メールアドレス</label>
            <input id="email" name="email" type="email" autoComplete="email" required />
          </div>
          <div className="field">
            <label htmlFor="password">パスワード（8文字以上）</label>
            <input id="password" name="password" type="password" autoComplete="new-password" minLength={8} required />
          </div>
          <label className="check-agree">
            <input type="checkbox" name="agree" required />
            <span><Link href="/legal/terms" target="_blank">利用規約</Link>と<Link href="/legal/privacy" target="_blank">プライバシーポリシー</Link>に同意します</span>
          </label>
          <button className="btn" type="submit">登録する</button>
        </form>
        <p className="muted">登録済みの方は <Link href="/login">ログイン</Link></p>
      </div>
    </div>
  );
}
