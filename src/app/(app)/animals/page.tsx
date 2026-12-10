import Link from "next/link";
import { requireLedger } from "@/lib/ledger/context";
import { SEX_LABEL, SPECIES_LABEL } from "@/lib/types";
import type { AnimalRow } from "@/lib/types";
import { IssueList, LinkButton, PageHeader, SavedNotice, StatusBadge, fmt } from "@/components/ui";

export default async function AnimalsPage({ searchParams }: { searchParams: Promise<{ saved?: string; error?: string }> }) {
  const { supabase, business } = await requireLedger();
  const { saved, error } = await searchParams;
  const { data } = await supabase.from("animals").select("*").eq("business_id", business.id).order("created_at", { ascending: false });
  const animals = (data ?? []) as AnimalRow[];
  return (
    <>
      <PageHeader title="個体台帳" desc={`${animals.length}件`}>
        <LinkButton href="/animals/new">＋ 個体を登録</LinkButton>
      </PageHeader>
      <SavedNotice saved={saved} error={error} />
      <div className="card table-wrap">
        <table>
          <thead>
            <tr><th>名前</th><th>種</th><th>品種</th><th>性別</th><th>生年月日</th><th>マイクロチップ</th><th>入手先／入手日</th><th>状態</th><th /></tr>
          </thead>
          <tbody>
            {animals.length === 0 && <tr><td colSpan={9} className="muted">まだ登録がありません。</td></tr>}
            {animals.map((a) => (
              <tr key={a.id} className={a.status === "draft" ? "is-draft" : ""}>
                <td>{fmt(a.name)}</td>
                <td>{a.species ? SPECIES_LABEL[a.species] : "—"}</td>
                <td>{fmt(a.breed)}</td>
                <td>{a.sex ? SEX_LABEL[a.sex] : "—"}</td>
                <td>{fmt(a.birth_date)}</td>
                <td>{fmt(a.microchip_no)}</td>
                <td>{fmt(a.acquired_from)}<br /><span className="muted">{fmt(a.acquired_on)}</span></td>
                <td><StatusBadge status={a.status} /><IssueList issues={a.issues} /></td>
                <td><Link href={`/animals/${a.id}`}>編集</Link></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
