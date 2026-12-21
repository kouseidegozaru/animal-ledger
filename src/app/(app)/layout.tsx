import type { Metadata } from "next";
import Link from "next/link";
import { requireUser } from "@/lib/ledger/context";
import { logout } from "./actions";
import { MaintenanceBanner } from "@/components/MaintenanceBanner";

// アプリ画面は検索結果に出さない（robots.txt でも disallow）
export const metadata: Metadata = { robots: { index: false, follow: false } };

// requireUser() はセッション依存のため全ページを動的生成にする。
// 無いとビルド時に静的生成され、未ログイン時のリダイレクト（/login 行き）が
// キャッシュに焼き付き、ログイン済みの人も /login と /dashboard の往復になる。
export const dynamic = "force-dynamic";

const NAV = [
  ["/dashboard", "ダッシュボード"],
  ["/animals", "個体台帳"],
  ["/care-records", "取引・保管"],
  ["/daily-logs", "日次記録"],
  ["/breeding", "繁殖記録"],
  ["/reports", "定期報告"],
  ["/inspection", "立入出力"],
  ["/import", "CSV取り込み"],
  ["/audit", "監査ログ"],
  ["/help", "ヘルプ"],
  ["/settings", "事業所設定"],
  ["/settings/billing", "料金・お支払い"],
] as const;

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const { business, user } = await requireUser();
  return (
    <>
      <header className="site-header no-print">
        <div className="inner">
          <Link href="/dashboard" className="brand">🐾 どうぶつ台帳</Link>
          <nav className="nav" aria-label="メイン">
            {NAV.map(([href, label]) => (
              <Link key={href} href={href}>{label}</Link>
            ))}
          </nav>
          <form action={logout} className="userbox">
            <span>{business?.name ?? user.email}</span>
            <button type="submit">ログアウト</button>
          </form>
        </div>
      </header>
      <main>
        <MaintenanceBanner />
        {children}
      </main>
    </>
  );
}
