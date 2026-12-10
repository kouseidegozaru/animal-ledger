import Link from "next/link";
import { requireLedger } from "@/lib/ledger/context";
import { loadSubmission } from "@/lib/ledger/queries";
import { nextReportDeadline } from "@/lib/agents/report";
import { summarizeMother } from "@/lib/agents/breeding-guard";
import { todayJst } from "@/lib/dates";
import { CARE_TYPE_LABEL } from "@/lib/types";
import type { AnimalRow, BreedingRow, CareRecordRow, DailyLogRow } from "@/lib/types";
import { PageHeader, WarningList, fmt } from "@/components/ui";

export default async function DashboardPage() {
  const ctx = await requireLedger();
  const { supabase, business } = ctx;
  const today = todayJst();
  const deadline = nextReportDeadline(today);
  const b = business.id;
  const [{ data: todayLogs }, { data: breeding }, { data: animals }, { data: recentCare }, { data: recentDaily }, submission, drafts] = await Promise.all([
    supabase.from("daily_logs").select("*").eq("business_id", b).eq("log_date", today),
    supabase.from("breeding_records").select("*").eq("business_id", b),
    supabase.from("animals").select("*").eq("business_id", b).eq("status", "confirmed"),
    supabase.from("care_records").select("*").eq("business_id", b).order("created_at", { ascending: false }).limit(5),
    supabase.from("daily_logs").select("*").eq("business_id", b).order("created_at", { ascending: false }).limit(5),
    loadSubmission(ctx, deadline.fiscalYear),
    Promise.all(["animals", "care_records", "daily_logs", "breeding_records"].map((t) =>
      supabase.from(t).select("id", { count: "exact", head: true }).eq("business_id", b).eq("status", "draft"))),
  ]);

  const logs = (todayLogs ?? []) as DailyLogRow[];
  const confirmedToday = logs.filter((l) => l.status === "confirmed");
  const fullyDone = confirmedToday.some((l) => l.cleaned && l.disinfected && l.patrolled);
  const records = (breeding ?? []) as BreedingRow[];
  const ani = (animals ?? []) as AnimalRow[];
  const warned = ani
    .filter((a) => a.sex === "female" && records.some((r) => r.mother_id === a.id))
    .map((a) => ({ a, s: summarizeMother(a, records.filter((r) => r.mother_id === a.id)) }))
    .filter(({ s }) => s.warnings.length > 0);
  const draftCount = drafts.reduce((n, r) => n + (r.count ?? 0), 0);
  const submitted = submission?.status === "submitted";
  const deadlineClass = submitted ? "ok" : deadline.daysLeft <= 14 ? "danger" : deadline.daysLeft <= 45 ? "warn" : "";

  const recent = [
    ...((recentCare ?? []) as CareRecordRow[]).map((r) => ({ at: r.created_at, kind: "取引・保管", text: `${fmt(r.record_date)} ${r.record_type ? CARE_TYPE_LABEL[r.record_type] : ""} ${fmt(r.counterparty_name)}`, href: "/care-records" })),
    ...((recentDaily ?? []) as DailyLogRow[]).map((l) => ({ at: l.created_at, kind: "日次記録", text: `${fmt(l.log_date)} 実施者: ${fmt(l.performed_by)}`, href: "/daily-logs" })),
  ].sort((x, y) => y.at.localeCompare(x.at)).slice(0, 6);

  return (
    <>
      <PageHeader title="ダッシュボード" desc={`${business.name}　${today}`} />
      {ctx.access.level === "readonly" && (
        <div className="notice warn">
          無料期間が終了しているため、現在は<strong>閲覧のみ</strong>です（記録の追加・編集はできません。閲覧・CSV出力・印刷は引き続きできます）。
          <Link href="/settings/billing"> 料金・お支払い → </Link>
        </div>
      )}
      <div className="grid">
        <div className={`card ${confirmedToday.length === 0 ? "danger" : fullyDone ? "ok" : "warn"}`}>
          <h2>今日の日次記録</h2>
          <div className="big">{confirmedToday.length === 0 ? "未記録" : fullyDone ? "記録済み" : "一部未実施"}</div>
          <p className="muted">
            {confirmedToday.length === 0 ? "清掃・消毒・巡回確認を記録してください。" : fullyDone ? "清掃・消毒・巡回確認はすべて記録済みです。" : "未実施の項目があります。"}
            {logs.length > confirmedToday.length && "（下書きあり）"}
          </p>
          <Link href="/daily-logs">日次記録を開く →</Link>
        </div>
        <div className={`card ${warned.some(({ s }) => s.warnings.some((w) => w.level === "error")) ? "danger" : warned.length ? "warn" : "ok"}`}>
          <h2>繁殖警告</h2>
          <div className="big">{warned.length}件</div>
          {warned.length === 0 && <p className="muted">警告はありません。</p>}
          {warned.slice(0, 3).map(({ a, s }) => (
            <div key={a.id}><strong>{a.name}</strong>（{s.lifetimeBirths}/{s.limit}回）<WarningList warnings={s.warnings} /></div>
          ))}
          <Link href="/breeding">繁殖記録を開く →</Link>
        </div>
        <div className={`card ${deadlineClass}`}>
          <h2>定期報告の期限（5月30日）</h2>
          <div className="big">{submitted ? "提出済み" : `あと${deadline.daysLeft}日`}</div>
          <p className="muted">{deadline.deadline} 期限 ／ 対象: {deadline.fiscalYear}年度分</p>
          <Link href={`/reports?year=${deadline.fiscalYear}`}>定期報告を開く →</Link>
        </div>
        <div className={`card ${draftCount > 0 ? "warn" : ""}`}>
          <h2>下書き</h2>
          <div className="big">{draftCount}件</div>
          <p className="muted">必須項目が足りない記録は下書きのままで、確定した台帳や定期報告の集計には含まれません。</p>
        </div>
      </div>
      <div className="card">
        <h2>最近の記録</h2>
        {recent.length === 0 ? <p className="muted">まだ記録がありません。</p> : (
          <ul style={{ margin: 0, paddingLeft: "1.1rem" }}>
            {recent.map((r, i) => <li key={i}><span className="badge">{r.kind}</span> <Link href={r.href}>{r.text}</Link></li>)}
          </ul>
        )}
      </div>
    </>
  );
}
