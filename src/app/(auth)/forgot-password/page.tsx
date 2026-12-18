import type { Metadata } from "next";
import Link from "next/link";
import { forgotPassword } from "../actions";
import { MaintenanceBanner } from "@/components/MaintenanceBanner";

// 読み取り専用モード（MAINTENANCE_READONLY）の案内を実行時に読む
export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "パスワードの再設定", robots: { index: false, follow: false } };

export default async function ForgotPasswordPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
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
