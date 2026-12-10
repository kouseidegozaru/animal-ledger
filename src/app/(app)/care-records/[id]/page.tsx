import { notFound } from "next/navigation";
import { requireLedger } from "@/lib/ledger/context";
import type { AnimalRow, CareRecordRow } from "@/lib/types";
import { PageHeader } from "@/components/ui";
import CareForm from "../CareForm";

export default async function EditCareRecordPage({ params }: { params: Promise<{ id: string }> }) {
  const { supabase, business } = await requireLedger();
  const { id } = await params;
  const [{ data: rec }, { data: animals }] = await Promise.all([
    supabase.from("care_records").select("*").eq("id", id).eq("business_id", business.id).maybeSingle(),
    supabase.from("animals").select("*").eq("business_id", business.id).order("name"),
  ]);
  if (!rec) notFound();
  return (
    <>
      <PageHeader title="取引・保管記録を編集" />
      <CareForm record={rec as CareRecordRow} animals={(animals ?? []) as AnimalRow[]} />
    </>
  );
}
