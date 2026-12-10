import { SEXES, SEX_LABEL, SPECIES, SPECIES_LABEL } from "@/lib/types";
import type { AnimalRow } from "@/lib/types";
import { Field, IssueList, Select } from "@/components/ui";
import { TrackedForm } from "@/components/Tracked";
import { saveAnimal } from "./actions";

export default function AnimalForm({ animal }: { animal?: AnimalRow }) {
  return (
    <TrackedForm action={saveAnimal} className="card stack" track={animal ? undefined : { name: "record_created", params: { record_type: "animal" } }}>
      {animal && <input type="hidden" name="id" value={animal.id} />}
      <Field label="名前" name="name" required><input id="name" name="name" type="text" defaultValue={animal?.name ?? ""} /></Field>
      <Field label="種" name="species" required>
        <Select name="species" defaultValue={animal?.species} options={SPECIES.map((s) => ({ value: s, label: SPECIES_LABEL[s] }))} />
      </Field>
      <Field label="品種" name="breed"><input id="breed" name="breed" type="text" defaultValue={animal?.breed ?? ""} /></Field>
      <Field label="性別" name="sex">
        <Select name="sex" defaultValue={animal?.sex} blank="未選択" options={SEXES.map((s) => ({ value: s, label: SEX_LABEL[s] }))} />
      </Field>
      <Field label="生年月日" name="birth_date"><input id="birth_date" name="birth_date" type="date" defaultValue={animal?.birth_date ?? ""} /></Field>
      <Field label="マイクロチップ番号" name="microchip_no"><input id="microchip_no" name="microchip_no" type="text" inputMode="numeric" defaultValue={animal?.microchip_no ?? ""} /></Field>
      <Field label="入手先" name="acquired_from"><input id="acquired_from" name="acquired_from" type="text" defaultValue={animal?.acquired_from ?? ""} /></Field>
      <Field label="入手日" name="acquired_on"><input id="acquired_on" name="acquired_on" type="date" defaultValue={animal?.acquired_on ?? ""} /></Field>
      <Field label="備考" name="notes" wide><textarea id="notes" name="notes" defaultValue={animal?.notes ?? ""} /></Field>
      {animal && <div className="field wide"><IssueList issues={animal.issues} /></div>}
      <div className="field wide"><button className="btn" type="submit">{animal ? "更新する" : "登録する"}</button></div>
    </TrackedForm>
  );
}
