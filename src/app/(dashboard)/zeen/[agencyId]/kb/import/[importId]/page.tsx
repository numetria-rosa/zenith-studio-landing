import { requireTravelPage } from "@/lib/zeen/access";
import { notFound, redirect } from "next/navigation";
import { db } from "@/lib/db";
import { rowSummary, rowTitle, type ImportKind, type ParsedRow } from "@/lib/zeen/kb/import";
import { agencyCurrency } from "@/lib/zeen/kb/store";
import { symbolFor } from "@/lib/zeen/kb/money";
import { cleanFaq } from "@/lib/zeen/kb/faq";
import { cleanInfo } from "@/lib/zeen/kb/info";
import { cleanPackage } from "@/lib/zeen/kb/package";
import { cleanTrip } from "@/lib/zeen/kb/trip";
import { ImportReview, type ReviewRow } from "./ImportReview";

export const metadata = { title: "Review your import" };

type Stored = { rowNumber: number; raw: Record<string, string>; fields: ParsedRow["fields"]; docId?: string };

export default async function ImportReviewPage({ params }: { params: Promise<{ agencyId: string; importId: string }> }) {
  const { agencyId, importId } = await params;
  await requireTravelPage(agencyId);
  const imp = await db.waImport.findFirst({ where: { id: importId, agencyId }, include: { rows: { orderBy: { id: "asc" } } } });
  if (!imp) notFound();
  if (imp.status !== "REVIEW") redirect(`/zeen/${agencyId}/kb?tab=import`);
  const currency = await agencyCurrency(agencyId);
  const rows: ReviewRow[] = imp.rows
    .map((r) => {
      const kind = r.kind as ImportKind;
      const d = r.data as unknown as Stored;
      const fields = kind === "trip" ? cleanTrip(d.fields) : kind === "package" ? cleanPackage(d.fields) : kind === "faq" ? cleanFaq(d.fields) : cleanInfo(d.fields);
      const issues = (r.issues as string[] | null) ?? [];
      const price = kind === "trip" ? cleanTrip(d.fields).seasons.find((s) => s.adult !== null)?.adult : kind === "package" ? cleanPackage(d.fields).total : null;
      return {
        id: r.id, rowNumber: d.rowNumber, kind, title: rowTitle({ kind, fields }), summary: rowSummary({ kind, fields, rowNumber: d.rowNumber, issues }, currency), issues, include: r.include, added: !!d.docId, raw: d.raw,
        edit: { name: rowTitle({ kind, fields }), nights: kind === "trip" ? String(cleanTrip(d.fields).nights ?? "") : "", price: price == null ? "" : String(price), answer: kind === "faq" ? cleanFaq(d.fields).answer : kind === "info" ? cleanInfo(d.fields).content : "" },
      };
    })
    .sort((a, b) => a.rowNumber - b.rowNumber);
  return <ImportReview agencyId={agencyId} importId={importId} filename={imp.filename} rows={rows} symbol={symbolFor(currency)} skipped={0} />;
}
