import { requireLedger } from "@/lib/ledger/context";
import { verifyChain } from "@/lib/agents/audit";
import type { AuditRow } from "@/lib/types";
import { PageHeader } from "@/components/ui";

const ACTION: Record<AuditRow["action"], string> = { create: "作成", update: "変更", confirm: "確定", delete: "削除" };
const ENTITY: Record<string, string> = {
  business: "事業所", animal: "個体", care_record: "取引・保管記録", daily_log: "日次記録", breeding_record: "繁殖記録", report_submission: "定期報告",
};
const LIMIT = 300;

export default async function AuditPage() {
  const { supabase, business } = await requireLedger();
  const { data } = await supabase.from("audit_logs").select("*").eq("business_id", business.id).order("id", { ascending: false }).limit(LIMIT);
  const latestFirst = (data ?? []) as AuditRow[];
  const verification = verifyChain([...latestFirst].reverse(), latestFirst.length < LIMIT);
  return (
    <>
      <PageHeader title="監査ログ" desc="台帳を作成・変更・確定した履歴です。記録は追記専用で、ハッシュ連鎖により改ざんを検出できます。" />
      <div className={`notice ${verification.ok ? "ok" : "danger"}`}>
        {verification.ok
          ? `履歴の整合性チェック: 問題ありません（${verification.checked}件を確認しました${latestFirst.length >= LIMIT ? "・直近分" : ""}）`
          : `履歴の整合性チェック: 問題が見つかりました（${verification.reason}）`}
      </div>
      <div className="card table-wrap">
        <table>
          <thead><tr><th>日時 (JST)</th><th>操作</th><th>対象</th><th>実施者</th><th>ハッシュ</th></tr></thead>
          <tbody>
            {latestFirst.length === 0 && <tr><td colSpan={5} className="muted">まだ履歴がありません。</td></tr>}
            {latestFirst.map((a) => (
              <tr key={a.id}>
                <td>{new Date(a.created_at).toLocaleString("ja-JP", { timeZone: "Asia/Tokyo" })}</td>
                <td>{ACTION[a.action] ?? a.action}</td>
                <td>{ENTITY[a.entity_type] ?? a.entity_type}</td>
                <td className="hash">{a.actor_id.slice(0, 8)}</td>
                <td className="hash">{a.entry_hash.slice(0, 16)}…</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
