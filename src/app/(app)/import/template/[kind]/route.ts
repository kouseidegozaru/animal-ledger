import { csvResponse, toCsv } from "@/lib/csv";
import { IMPORT_SPECS, isImportKind, templateCsvRows } from "@/lib/import";
import { requireLedger } from "@/lib/ledger/context";

// /import/template/animals, /import/template/care-records
export async function GET(_req: Request, { params }: { params: Promise<{ kind: string }> }) {
  await requireLedger();
  const { kind } = await params;
  if (!isImportKind(kind)) return new Response("Not found", { status: 404 });
  const { header, rows } = templateCsvRows(kind);
  return csvResponse(IMPORT_SPECS[kind].filename, toCsv(header, rows));
}
