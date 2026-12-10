import { requireLedger } from "@/lib/ledger/context";
import type { AnimalRow, BreedingRow } from "@/lib/types";
import { SPECIES_LABEL } from "@/lib/types";
import { evaluateBreeding, summarizeMother, DOG_LIFETIME_BIRTH_LIMIT } from "@/lib/agents/breeding-guard";
import { Field, IssueList, PageHeader, SavedNotice, Select, StatusBadge, WarningList, fmt } from "@/components/ui";
import { TrackedForm } from "@/components/Tracked";
import { saveBreeding } from "./actions";

export default async function BreedingPage({ searchParams }: { searchParams: Promise<{ saved?: string; error?: string }> }) {
  const { supabase, business } = await requireLedger();
  const { saved, error } = await searchParams;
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
      <PageHeader title="繁殖記録" desc="交配・出産の記録です（5年保存）。犬の生涯出産回数は上限6回、犬・猫の交配時の雌の年齢は満6歳以下が基準で、超えそうなときに警告が出ます。猫には生涯出産回数の上限の規定はありません。" />
      <SavedNotice saved={saved} error={error} />
      <div className="notice warn no-print">警告の基準は法令で定められています。最新の内容は自治体・環境省の案内でご確認ください（出典: <a href="https://www.env.go.jp/nature/dobutsu/aigo/1_law/trader.html" target="_blank" rel="noreferrer">環境省「第一種動物取扱業者の規制」</a>）。</div>

      <TrackedForm action={saveBreeding} className="card stack" track={{ name: "record_created", params: { record_type: "breeding" } }}>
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
        <Field label="出産後の雌の状態（獣医師の診断結果）" name="vet_diagnosis_note" wide>
          <textarea id="vet_diagnosis_note" name="vet_diagnosis_note" placeholder="帝王切開の場合は特に、出産後の雌の状態と獣医師の診断結果を記録してください" />
        </Field>
        <div className="field wide">
          <span className="lbl">交配年齢の例外</span>
          <div className="checks">
            <label><input type="checkbox" name="age_exception_proof" /> 満7歳時点の出産回数証明あり</label>
          </div>
          <p className="muted">交配時の雌の年齢は満6歳以下が基準です。満7歳時点で生涯出産回数が規定未満（犬6回未満／猫10回未満）である証明がある場合は、満8歳未満まで交配できるとされています。</p>
        </div>
        <Field label="備考" name="notes" wide><textarea id="notes" name="notes" /></Field>
        <div className="field wide"><button className="btn" type="submit">記録する</button></div>
      </TrackedForm>

      <h2>母個体ごとの生涯出産回数</h2>
      <div className="grid">
        {summaries.length === 0 && <p className="muted">繁殖記録のある母個体はまだありません。</p>}
        {summaries.map(({ mother, s }) => {
          const level = s.warnings.some((w) => w.level === "error") ? "danger" : s.warnings.length ? "warn" : "";
          return (
            <div key={mother.id} className={`card ${level}`}>
              <h3>{mother.name} <span className="muted">{mother.species ? SPECIES_LABEL[mother.species] : ""}</span></h3>
              <div className="big">{s.lifetimeBirths}<span className="muted"> / {s.limit ?? "—"} 回</span></div>
              {s.limit === null && <p className="muted">{mother.species === "cat" ? "猫には生涯出産回数の上限の規定はありません" : "犬以外は上限の対象外です"}</p>}
              <WarningList warnings={s.warnings} />
            </div>
          );
        })}
      </div>

      <div className="card table-wrap">
        <h2>記録一覧</h2>
        <table>
          <thead><tr><th>母個体</th><th>交配日</th><th>交配相手</th><th>出産日</th><th className="num">頭数</th><th>帝王切開／証明</th><th>出産後の状態・診断結果</th><th>警告</th><th>状態</th></tr></thead>
          <tbody>
            {records.length === 0 && <tr><td colSpan={9} className="muted">まだ記録がありません。</td></tr>}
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
                  <td>{fmt(r.vet_diagnosis_note)}</td>
                  <td><WarningList warnings={warnings} /></td>
                  <td><StatusBadge status={r.status} /><IssueList issues={r.issues.filter((i) => i.severity === "error" && r.status === "draft")} /></td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <p className="muted">犬の生涯出産回数の上限は {DOG_LIFETIME_BIRTH_LIMIT} 回です（猫には規定がありません）。交配年齢は満6歳以下が基準です（満7歳以上で警告が出ます。満7歳時点の出産回数証明があれば満8歳未満まで交配できます）。帝王切開の出生証明書・診断書は5年間の保存が必要です。</p>
      </div>
    </>
  );
}
