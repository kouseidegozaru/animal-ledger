"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { LEGAL_DOCS, OPERATOR } from "@/lib/site";

/** ルート共通フッター。LP（/）は専用フッター（免責文つき）を持つため表示しない */
export function SiteFooter() {
  if (usePathname() === "/") return null;
  return (
    <footer className="footer">
      <p>
        本サービスは記録・集計の支援ツールであり、法的助言ではありません。法令の数値・期限・基準（保存年限5年、定期報告の期限5月30日、犬の生涯出産回数の上限6回など）は、
        最終確認を必ず自治体・環境省の最新案内で行ってください。
      </p>
      <nav className="footer-links no-print" aria-label="法務・ヘルプ">
        <Link href="/help">ヘルプ</Link>
        {LEGAL_DOCS.map((d) => (
          <Link key={d.slug} href={`/legal/${d.slug}`}>{d.title}</Link>
        ))}
      </nav>
      <p className="no-print">運営: {OPERATOR.name}</p>
    </footer>
  );
}
