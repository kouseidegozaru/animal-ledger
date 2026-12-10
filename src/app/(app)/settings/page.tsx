import { requireUser } from "@/lib/ledger/context";
import { BUSINESS_TYPES, BUSINESS_TYPE_LABEL } from "@/lib/types";
import { Field, PageHeader } from "@/components/ui";
import { saveBusiness } from "./actions";

export default async function SettingsPage({ searchParams }: { searchParams: Promise<{ saved?: string; error?: string; setup?: string }> }) {
  const { business } = await requireUser();
  const sp = await searchParams;
  return (
    <>
      <PageHeader title="事業所設定" desc="第一種動物取扱業の登録情報です。台帳・定期報告・立入出力に使われます。" />
      {!business && <div className="notice warn">はじめに事業所情報を登録してください。登録すると各台帳が使えるようになります。</div>}
      {sp.saved && <div className="notice ok">保存しました。</div>}
      {sp.error && <div className="notice danger">{sp.error}</div>}
      <form action={saveBusiness} className="card stack">
        <Field label="事業所名" name="name" required wide>
          <input id="name" name="name" type="text" defaultValue={business?.name ?? ""} required />
        </Field>
        <Field label="第一種動物取扱業 登録番号" name="registration_number">
          <input id="registration_number" name="registration_number" type="text" defaultValue={business?.registration_number ?? ""} />
        </Field>
        <Field label="都道府県" name="prefecture">
          <input id="prefecture" name="prefecture" type="text" defaultValue={business?.prefecture ?? ""} />
        </Field>
        <Field label="動物取扱責任者名" name="handler_name">
          <input id="handler_name" name="handler_name" type="text" defaultValue={business?.handler_name ?? ""} />
        </Field>
        <div className="field wide">
          <span className="lbl">業種（複数選択可）</span>
          <div className="checks">
            {BUSINESS_TYPES.map((t) => (
              <label key={t}>
                <input type="checkbox" name="business_types" value={t} defaultChecked={business?.business_types.includes(t)} />
                {BUSINESS_TYPE_LABEL[t]}
              </label>
            ))}
          </div>
        </div>
        <div className="field wide">
          <button className="btn" type="submit">保存する</button>
        </div>
      </form>
    </>
  );
}
