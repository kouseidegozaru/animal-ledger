import { CARE_TYPES, CARE_TYPE_LABEL, SPECIES, SPECIES_LABEL } from "@/lib/types";
import type { AnimalRow, CareRecordRow } from "@/lib/types";
import { Field, IssueList, Select } from "@/components/ui";
import { todayJst } from "@/lib/dates";
import { TrackedForm } from "@/components/Tracked";
import { saveCareRecord } from "./actions";

export default function CareForm({ record, animals }: { record?: CareRecordRow; animals: AnimalRow[] }) {
  return (
    <TrackedForm action={saveCareRecord} className="card stack" track={record ? undefined : { name: "record_created", params: { record_type: "care_record" } }}>
      {record && <input type="hidden" name="id" value={record.id} />}
      <Field label="日付" name="record_date" required>
        <input id="record_date" name="record_date" type="date" defaultValue={record?.record_date ?? todayJst()} />
      </Field>
      <Field label="種別" name="record_type" required>
        <Select name="record_type" defaultValue={record?.record_type} options={CARE_TYPES.map((t) => ({ value: t, label: CARE_TYPE_LABEL[t] }))} />
      </Field>
      <Field label="相手方（飼い主・購入者等）氏名" name="counterparty_name" required>
        <input id="counterparty_name" name="counterparty_name" type="text" defaultValue={record?.counterparty_name ?? ""} />
      </Field>
      <Field label="個体台帳の個体" name="animal_id">
        <Select name="animal_id" defaultValue={record?.animal_id} blank="（個体台帳にない動物）"
          options={animals.filter((a) => a.status === "confirmed").map((a) => ({ value: a.id, label: `${a.name}（${a.species ? SPECIES_LABEL[a.species] : ""}）` }))} />
      </Field>
      <Field label="預かり動物名（台帳にない場合）" name="animal_name">
        <input id="animal_name" name="animal_name" type="text" defaultValue={record?.animal_name ?? ""} />
      </Field>
      <Field label="動物の種（台帳にない場合は必須）" name="animal_species">
        <Select name="animal_species" defaultValue={record?.animal_species} blank="選択してください" options={SPECIES.map((s) => ({ value: s, label: SPECIES_LABEL[s] }))} />
      </Field>
      <Field label="内容メモ" name="content" wide><textarea id="content" name="content" defaultValue={record?.content ?? ""} /></Field>
      {record && <div className="field wide"><IssueList issues={record.issues} /></div>}
      <div className="field wide"><button className="btn" type="submit">{record ? "更新する" : "登録する"}</button></div>
    </TrackedForm>
  );
}
