import { notFound } from "next/navigation";
import { requireLedger } from "@/lib/ledger/context";
import type { AnimalRow, CareRecordRow } from "@/lib/types";
import { PageHeader } from "@/components/ui";
import CareForm from "../CareForm";

export default async function EditCareRecordPage({ params }: { params: Promise<{ id: string }> }) {
  const { db } = await requireLedger();
  const { id } = await params;
  const [rec, animals] = await Promise.all([
    db.get<CareRecordRow>("care_records", id),
    db.list<AnimalRow>("animals", { order: [{ col: "name", ascending: true }] }),
  ]);
  if (!rec) notFound();
  return (
    <>
      <PageHeader title="取引・保管記録を編集" />
      <CareForm record={rec as CareRecordRow} animals={(animals ?? []) as AnimalRow[]} />
    </>
  );
}
