import type { Metadata } from "next";
import Link from "next/link";
import { TrackedForm } from "@/components/Tracked";
import { redirect } from "next/navigation";
import { signup } from "../actions";
import { isPlanetScale } from "@/lib/backend";
import { getSessionUser } from "@/lib/auth/server";
import { MaintenanceBanner } from "@/components/MaintenanceBanner";

export const metadata: Metadata = {
  title: "新規登録（30日間無料）",
  description: "どうぶつ台帳の新規登録。ペットホテル・販売・ブリーダー向けの動物取扱業の台帳を、登録日から30日間無料でお試しいただけます。カードを登録しなければ課金されません。",
  alternates: { canonical: "/signup" },
};

export default async function SignupPage({ searchParams }: { searchParams: Promise<{ error?: string; next?: string }> }) {
  const { error, next } = await searchParams;
  const safeNext = next && /^\/invite\/[0-9a-fA-F-]{36}$/.test(next) ? next : null;
  if (isPlanetScale() && (await getSessionUser())) redirect(safeNext ?? "/dashboard");
  return (
    <div className="auth">
      <h1 style={{ textAlign: "center", marginBottom: "1rem" }}>🐾 どうぶつ台帳</h1>
      <div className="card">
        <h1>新規登録</h1>
        <MaintenanceBanner />
        {error && <div className="notice danger">{error}</div>}
        <TrackedForm action={signup} track={{ name: "sign_up", params: { method: "email" } }}>
          {safeNext && <input type="hidden" name="next" value={safeNext} />}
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
        </TrackedForm>
        <p className="muted">登録済みの方は <Link href={safeNext ? `/login?next=${encodeURIComponent(safeNext)}` : "/login"}>ログイン</Link></p>
      </div>
    </div>
  );
}
