import { notFound, redirect } from "next/navigation";
import { db } from "@/lib/db";
import { requireTravelPage } from "@/lib/zeen/access";
import { columnNames, countsDays, type Suggestion } from "@/lib/zeen/kb/smart-import";
import { smartImportAllowed } from "@/lib/zeen/plans";
import { MatchView } from "./MatchView";

export const metadata = { title: "Check the matches" };

export default async function MatchPage({ params }: { params: Promise<{ agencyId: string; importId: string }> }) {
  const { agencyId, importId } = await params;
  await requireTravelPage(agencyId);
  const [imp, sub] = await Promise.all([
    db.waImport.findFirst({ where: { id: importId, agencyId }, include: { rows: { where: { kind: "source" } } } }),
    db.waSubscription.findUnique({ where: { agencyId }, select: { plan: true, status: true } }),
  ]);
  if (!imp) notFound();
  if (imp.status === "REVIEW") redirect(`/zeen/${agencyId}/kb/import/${importId}`);
  const source = imp.rows[0]?.data as unknown as { cells: string[][]; suggestion: Suggestion; ai: boolean; rowsAbove?: number; mixed?: boolean } | undefined;
  if (imp.status !== "MAPPING" || !source || !smartImportAllowed(sub)) redirect(`/zeen/${agencyId}/kb?tab=import`);
  const [header, ...rows] = source.cells;
  return (
    <MatchView
      agencyId={agencyId}
      importId={importId}
      filename={imp.filename}
      columns={columnNames(header!)}
      header={header!}
      samples={header!.map((_, i) => rows[0]?.[i] ?? "")}
      dayColumns={header!.map((h, i) => countsDays(h, rows.slice(0, 5).map((r) => r[i] ?? "")))}
      rowsAbove={source.rowsAbove ?? 0}
      mixed={!!source.mixed}
      rowCount={rows.length}
      suggestion={source.suggestion}
      ai={source.ai}
    />
  );
}
