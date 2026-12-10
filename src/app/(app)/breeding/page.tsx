import { requireLedger } from "@/lib/ledger/context";
import type { AnimalRow, BreedingRow } from "@/lib/types";
import { SPECIES_LABEL } from "@/lib/types";
import { evaluateBreeding, summarizeMother, DOG_LIFETIME_BIRTH_LIMIT } from "@/lib/agents/breeding-guard";
import { Field, IssueList, PageHeader, SavedNotice, Select, StatusBadge, WarningList, fmt } from "@/components/ui";
import { saveBreeding } from "./actions";

export default async function BreedingPage({ searchParams }: { searchParams: Promise<{ saved?: string }> }) {
  const { supabase, business } = await requireLedger();
  const { saved } = await searchParams;
  const [{ data: rec }, { data: ani }] = await Promise.all([
    supabase.from("breeding_records").select("*").eq("business_id", business.id).order("mating_date", { ascending: false, nullsFirst: true }),
    supabase.from("animals").select("*").eq("business_id", business.id).eq("status", "confirmed"),
  ]);
  const records = (rec ?? []) as BreedingRow[];
  const animals = (ani ?? []) as AnimalRow[];
  const byId = new Map(animals.map((a) => [a.id, a]));
  const mothers = animals.filter((a) => a.sex === "female");
  const summaries = mothers
    .map((m) => ({ mother: m, s: summarizeMother(m, records.filter((r) => r.mother_id === m.id)) }))
    .filter(({ s, mother }) => s.lifetimeBirths > 0 || records.some((r) => r.mother_id === mother.id));
  return (
    <>
      <PageHeader title="繁殖台帳" desc="交配・出産の記録（5年保存）。犬は生涯出産回数の上限6回を超えないよう警告します。" />
      <SavedNotice saved={saved} />
      <div className="notice warn no-print">警告の基準値は法令・基準の最終確認が必要です。最終確認は自治体・環境省の最新案内で行ってください。</div>

      <form action={saveBreeding} className="card stack">
        <Field label="母個体（メスの個体）" name="mother_id" required>
          <Select name="mother_id" options={mothers.map((m) => ({ value: m.id, label: `${m.name}（${m.species ? SPECIES_LABEL[m.species] : ""}）` }))} />
        </Field>
        <Field label="交配日" name="mating_date"><input id="mating_date" name="mating_date" type="date" /></Field>
        <Field label="交配相手" name="sire_name"><input id="sire_name" name="sire_name" type="text" /></Field>
        <Field label="出産日（出産済みの場合）" name="birth_date"><input id="birth_date" name="birth_date" type="date" /></Field>
        <Field label="出産頭数" name="litter_size"><input id="litter_size" name="litter_size" type="number" min={0} max={30} /></Field>
        <div className="field">
          <span className="lbl">帝王切開</span>
          <div className="checks">
            <label><input type="checkbox" name="cesarean" /> 帝王切開</label>
            <label><input type="checkbox" name="vet_certificate" /> 獣医師の出生証明書・診断書あり</label>
          </div>
        </div>
        <Field label="備考" name="notes" wide><textarea id="notes" name="notes" /></Field>
        <div className="field wide"><button className="btn" type="submit">記録する</button></div>
      </form>

      <h2>母個体ごとの生涯出産回数</h2>
      <div className="grid">
        {summaries.length === 0 && <p className="muted">繁殖記録のある母個体はまだありません。</p>}
        {summaries.map(({ mother, s }) => {
          const level = s.warnings.some((w) => w.level === "error") ? "danger" : s.warnings.length ? "warn" : "";
          return (
            <div key={mother.id} className={`card ${level}`}>
              <h3>{mother.name} <span className="muted">{mother.species ? SPECIES_LABEL[mother.species] : ""}</span></h3>
              <div className="big">{s.lifetimeBirths}<span className="muted"> / {s.limit ?? "—"} 回</span></div>
              {s.limit === null && <p className="muted">犬以外は上限チェック対象外です</p>}
              <WarningList warnings={s.warnings} />
            </div>
          );
        })}
      </div>

      <div className="card table-wrap">
        <h2>記録一覧</h2>
        <table>
          <thead><tr><th>母個体</th><th>交配日</th><th>交配相手</th><th>出産日</th><th className="num">頭数</th><th>帝王切開／証明</th><th>警告</th><th>状態</th></tr></thead>
          <tbody>
            {records.length === 0 && <tr><td colSpan={8} className="muted">まだ記録がありません。</td></tr>}
            {records.map((r) => {
              const mother = r.mother_id ? byId.get(r.mother_id) : undefined;
              const warnings = mother && r.status === "confirmed"
                ? evaluateBreeding(mother, records.filter((x) => x.mother_id === mother.id), r).filter((w) => w.level !== "info")
                : [];
              return (
                <tr key={r.id} className={r.status === "draft" ? "is-draft" : ""}>
                  <td>{fmt(mother?.name)}</td><td>{fmt(r.mating_date)}</td><td>{fmt(r.sire_name)}</td><td>{fmt(r.birth_date)}</td>
                  <td className="num">{fmt(r.litter_size)}</td>
                  <td>{r.cesarean ? (r.vet_certificate ? "帝王切開／証明あり" : <span className="badge danger">帝王切開／証明なし</span>) : "—"}</td>
                  <td><WarningList warnings={warnings} /></td>
                  <td><StatusBadge status={r.status} /><IssueList issues={r.issues.filter((i) => i.severity === "error" && r.status === "draft")} /></td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <p className="muted">上限: 犬の生涯出産回数 {DOG_LIFETIME_BIRTH_LIMIT} 回。</p>
      </div>
    </>
  );
}
