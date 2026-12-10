import { requireLedger } from "@/lib/ledger/context";
import { PageHeader } from "@/components/ui";
import AnimalForm from "../AnimalForm";

export default async function NewAnimalPage() {
  await requireLedger();
  return (
    <>
      <PageHeader title="個体を登録" desc="名前と種は必須です。必須項目が足りない場合は下書きとして保存されます。" />
      <AnimalForm />
    </>
  );
}
