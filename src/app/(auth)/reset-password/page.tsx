import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { resetPasswordAction } from "../actions";
import { isPlanetScale } from "@/lib/backend";
import { MAX_PASSWORD_LENGTH } from "@/lib/auth/password";
import { MaintenanceBanner } from "@/components/MaintenanceBanner";

// APP_BACKEND を実行時に読む（ビルド時に旧系の 404 として固定されないように）
export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "新しいパスワードの設定", robots: { index: false, follow: false } };

// 再設定メールのリンク（/api/auth/reset-password/<token>）から ?token=… 付きでここへ戻る
export default async function ResetPasswordPage({ searchParams }: { searchParams: Promise<{ token?: string; error?: string }> }) {
  if (!isPlanetScale()) notFound();
  const { token, error } = await searchParams;
  const valid = !!token && token !== "INVALID_TOKEN" && /^[A-Za-z0-9_-]{8,256}$/.test(token);
  return (
    <div className="auth">
      <h1 style={{ textAlign: "center", marginBottom: "1rem" }}>🐾 どうぶつ台帳</h1>
      <div className="card">
        <h1>新しいパスワードの設定</h1>
        <MaintenanceBanner />
        {error && <div className="notice danger">{error}</div>}
        {!valid ? (
          <>
            <div className="notice danger">再設定のリンクが無効か、有効期限が切れています。もう一度お手続きください。</div>
            <p><Link href="/forgot-password">再設定メールを送り直す</Link></p>
          </>
        ) : (
          <form action={resetPasswordAction}>
            <input type="hidden" name="token" value={token} />
            <div className="field">
              <label htmlFor="password">新しいパスワード（8文字以上）</label>
              <input id="password" name="password" type="password" autoComplete="new-password" minLength={8} maxLength={MAX_PASSWORD_LENGTH} required />
            </div>
            <div className="field">
              <label htmlFor="password_confirm">新しいパスワード（確認）</label>
              <input id="password_confirm" name="password_confirm" type="password" autoComplete="new-password" minLength={8} maxLength={MAX_PASSWORD_LENGTH} required />
            </div>
            <button className="btn" type="submit">パスワードを変更する</button>
          </form>
        )}
      </div>
    </div>
  );
}
