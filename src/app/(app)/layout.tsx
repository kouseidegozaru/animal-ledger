import Link from "next/link";
import { requireUser } from "@/lib/ledger/context";
import { logout } from "./actions";

const NAV = [
  ["/", "ダッシュボード"],
  ["/animals", "個体台帳"],
  ["/care-records", "取引・保管"],
  ["/daily-logs", "日次記録"],
  ["/breeding", "繁殖台帳"],
  ["/reports", "定期報告"],
  ["/inspection", "立入出力"],
  ["/audit", "監査ログ"],
  ["/settings", "事業所設定"],
] as const;

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const { business, user } = await requireUser();
  return (
    <>
      <header className="site-header no-print">
        <div className="inner">
          <Link href="/" className="brand">🐾 どうぶつ台帳</Link>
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
      <main>{children}</main>
    </>
  );
}
