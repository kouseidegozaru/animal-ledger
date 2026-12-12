import type { Metadata } from "next";
import Link from "next/link";
import { getSessionUser } from "@/lib/auth/server";
import { isUuid } from "@/lib/permissions";
import { acceptInvite } from "./actions";
import { MaintenanceBanner } from "@/components/MaintenanceBanner";

export const metadata: Metadata = { title: "招待を受ける", robots: { index: false, follow: false } };

export default async function InvitePage({
  params, searchParams,
}: { params: Promise<{ token: string }>; searchParams: Promise<{ error?: string }> }) {
  const { token } = await params;
  const { error } = await searchParams;
  const valid = isUuid(token);
  const user = await getSessionUser();
  const next = encodeURIComponent(`/invite/${token}`);
  return (
    <div className="auth">
      <h1 style={{ textAlign: "center", marginBottom: "1rem" }}>🐾 どうぶつ台帳</h1>
      <div className="card">
        <h1>事業所への招待</h1>
        {!valid ? (
          <div className="notice danger">この招待リンクは正しくありません。リンクをもう一度ご確認ください。</div>
        ) : !user ? (
          <>
            <p>招待を受けるには、<strong>招待されたメールアドレス</strong>でログイン（または新規登録）してください。</p>
            <div className="actions">
              <Link className="btn" href={`/login?next=${next}`}>ログイン</Link>
              <Link className="btn secondary" href={`/signup?next=${next}`}>新規登録</Link>
            </div>
          </>
        ) : (
          <>
            <MaintenanceBanner />
            {error && <div className="notice danger">{error}</div>}
            <p>{user.email} でログイン中です。下のボタンから、招待された事業所に参加できます。</p>
            <form action={acceptInvite}>
              <input type="hidden" name="token" value={token} />
              <button className="btn" type="submit">招待を受けて参加する</button>
            </form>
          </>
        )}
      </div>
    </div>
  );
}
