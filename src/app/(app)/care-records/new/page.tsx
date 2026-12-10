import { requireLedger } from "@/lib/ledger/context";
import type { AnimalRow } from "@/lib/types";
import { PageHeader } from "@/components/ui";
import CareForm from "../CareForm";

export default async function NewCareRecordPage() {
  const { supabase, business } = await requireLedger();
  const { data } = await supabase.from("animals").select("*").eq("business_id", business.id).order("name");
  return (
    <>
      <PageHeader title="取引・保管記録を登録" desc="必須項目が揃わない場合は下書きとして保存されます。" />
      <CareForm animals={(data ?? []) as AnimalRow[]} />
    </>
  );
}
