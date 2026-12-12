import { requireLedger } from "@/lib/ledger/context";
import type { AnimalRow } from "@/lib/types";
import { PageHeader } from "@/components/ui";
import CareForm from "../CareForm";

export default async function NewCareRecordPage() {
  const { db } = await requireLedger();
  const data = await db.list<AnimalRow>("animals", { order: [{ col: "name", ascending: true }] });
  return (
    <>
      <PageHeader title="取引・保管記録を登録" desc="必須項目が足りない場合は下書きとして保存されます。" />
      <CareForm animals={(data ?? []) as AnimalRow[]} />
    </>
  );
}
