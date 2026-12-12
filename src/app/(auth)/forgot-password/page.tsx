import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { forgotPassword } from "../actions";
import { isPlanetScale } from "@/lib/backend";
import { MaintenanceBanner } from "@/components/MaintenanceBanner";

// APP_BACKEND を実行時に読む（ビルド時に旧系の 404 として固定されないように）
export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "パスワードの再設定", robots: { index: false, follow: false } };

// 新バックエンド（Better Auth）のみ。旧系（Supabase）では従来どおりこの画面は無い
export default async function ForgotPasswordPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  if (!isPlanetScale()) notFound();
  const { error } = await searchParams;
  return (
    <div className="auth">
      <h1 style={{ textAlign: "center", marginBottom: "1rem" }}>🐾 どうぶつ台帳</h1>
      <div className="card">
        <h1>パスワードの再設定</h1>
        <MaintenanceBanner />
        {error && <div className="notice danger">{error}</div>}
        <p className="muted">ご登録のメールアドレスを入力してください。パスワード再設定用のリンクをお送りします。</p>
        <form action={forgotPassword}>
          <div className="field">
            <label htmlFor="email">メールアドレス</label>
            <input id="email" name="email" type="email" autoComplete="email" required />
          </div>
          <button className="btn" type="submit">再設定メールを送る</button>
        </form>
        <p className="muted"><Link href="/login">ログインに戻る</Link></p>
      </div>
    </div>
  );
}
