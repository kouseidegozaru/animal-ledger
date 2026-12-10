import Link from "next/link";
import { requireLedger } from "@/lib/ledger/context";
import { CARE_TYPE_LABEL, SPECIES_LABEL } from "@/lib/types";
import type { AnimalRow, CareRecordRow } from "@/lib/types";
import { IssueList, LinkButton, PageHeader, SavedNotice, StatusBadge, fmt } from "@/components/ui";

export default async function CareRecordsPage({ searchParams }: { searchParams: Promise<{ saved?: string; error?: string }> }) {
  const { supabase, business } = await requireLedger();
  const { saved, error } = await searchParams;
  const [{ data }, { data: animalData }] = await Promise.all([
    supabase.from("care_records").select("*").eq("business_id", business.id).order("record_date", { ascending: false, nullsFirst: true }).order("created_at", { ascending: false }),
    supabase.from("animals").select("id,name,species").eq("business_id", business.id),
  ]);
  const records = (data ?? []) as CareRecordRow[];
  const animals = new Map(((animalData ?? []) as Pick<AnimalRow, "id" | "name" | "species">[]).map((a) => [a.id, a]));
  return (
    <>
      <PageHeader title="取引・保管記録" desc="販売・預かりなどの取引の記録です（5年保存）。">
        <LinkButton href="/care-records/new">＋ 記録を登録</LinkButton>
      </PageHeader>
      <SavedNotice saved={saved} error={error} />
      <div className="card table-wrap">
        <table>
          <thead><tr><th>日付</th><th>種別</th><th>動物</th><th>相手方</th><th>内容</th><th>保存期限</th><th>状態</th><th /></tr></thead>
          <tbody>
            {records.length === 0 && <tr><td colSpan={8} className="muted">まだ記録がありません。</td></tr>}
            {records.map((r) => {
              const a = r.animal_id ? animals.get(r.animal_id) : null;
              const sp = a?.species ?? r.animal_species;
              return (
                <tr key={r.id} className={r.status === "draft" ? "is-draft" : ""}>
                  <td>{fmt(r.record_date)}</td>
                  <td>{r.record_type ? CARE_TYPE_LABEL[r.record_type] : "—"}</td>
                  <td>{fmt(a?.name ?? r.animal_name)} <span className="muted">{sp ? SPECIES_LABEL[sp] : ""}</span></td>
                  <td>{fmt(r.counterparty_name)}</td>
                  <td>{fmt(r.content)}</td>
                  <td>{fmt(r.retain_until)}</td>
                  <td><StatusBadge status={r.status} /><IssueList issues={r.issues} /></td>
                  <td><Link href={`/care-records/${r.id}`}>編集</Link></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </>
  );
}
