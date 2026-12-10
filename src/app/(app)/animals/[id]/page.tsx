import { notFound } from "next/navigation";
import { requireLedger } from "@/lib/ledger/context";
import type { AnimalRow } from "@/lib/types";
import { PageHeader } from "@/components/ui";
import AnimalForm from "../AnimalForm";

export default async function EditAnimalPage({ params }: { params: Promise<{ id: string }> }) {
  const { supabase, business } = await requireLedger();
  const { id } = await params;
  const { data } = await supabase.from("animals").select("*").eq("id", id).eq("business_id", business.id).maybeSingle();
  if (!data) notFound();
  return (
    <>
      <PageHeader title="個体を編集" />
      <AnimalForm animal={data as AnimalRow} />
    </>
  );
}
