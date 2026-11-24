import type { WaKbDocumentKind, WaKbStatus } from "@prisma/client";
import { db } from "@/lib/db";
import { ingestDocument } from "@/lib/whatsapp-umrah/kb/ingest";
import { currencyForWhopPlanId } from "@/lib/whatsapp-umrah/whop-plans";
import type { Currency } from "./money";

/* Reading and writing the Zeen travel knowledge base. Every query is filtered by agencyId; a document id from the browser is
   only ever used together with the agency the signed-in owner belongs to. A LIVE document is chunked and embedded for the
   agent; a DRAFT has no chunks, so the agent never sees it. */

export type KbDoc<F = unknown> = { id: string; kind: WaKbDocumentKind; title: string; status: WaKbStatus; fields: F; updatedAt: Date };

export async function listDocs<F = unknown>(agencyId: string, kind: WaKbDocumentKind): Promise<KbDoc<F>[]> {
  const rows = await db.waKbDocument.findMany({ where: { agencyId, kind }, orderBy: { updatedAt: "desc" }, select: { id: true, kind: true, title: true, status: true, fields: true, updatedAt: true } });
  return rows.map((r) => ({ ...r, fields: r.fields as F }));
}

export async function getDoc<F = unknown>(agencyId: string, id: string, kind: WaKbDocumentKind): Promise<KbDoc<F> | null> {
  const r = await db.waKbDocument.findFirst({ where: { id, agencyId, kind }, select: { id: true, kind: true, title: true, status: true, fields: true, updatedAt: true } });
  return r ? { ...r, fields: r.fields as F } : null;
}

export async function countDocs(agencyId: string): Promise<Record<"TRIP" | "GROUP_PACKAGE" | "FAQ" | "INFO", number>> {
  const rows = await db.waKbDocument.groupBy({ by: ["kind"], where: { agencyId, kind: { in: ["TRIP", "GROUP_PACKAGE", "FAQ", "INFO"] } }, _count: { _all: true } });
  const out = { TRIP: 0, GROUP_PACKAGE: 0, FAQ: 0, INFO: 0 };
  for (const r of rows) out[r.kind as keyof typeof out] = r._count._all;
  return out;
}

/** The currency of the agency's market (from the Whop plan it bought); pounds when there is none. */
export async function agencyCurrency(agencyId: string): Promise<Currency> {
  const sub = await db.waSubscription.findUnique({ where: { agencyId }, select: { whopPlanId: true } });
  return currencyForWhopPlanId(sub?.whopPlanId);
}

export type SaveResult = { ok: true; id: string; status: WaKbStatus; warning?: string } | { ok: false; error: string };

/** Creates or updates one document. LIVE: re-chunked and embedded now (a failure is returned, and the document is kept as a draft so
    nothing half-saved is live). DRAFT: any old chunks are removed so the agent stops using it. */
export async function saveDoc(a: { agencyId: string; kind: WaKbDocumentKind; id?: string | null; title: string; fields: object; text: string; status: WaKbStatus }): Promise<SaveResult> {
  const title = a.title.trim() || "Untitled";
  const rawText = a.text.trim() || title;
  let id = a.id ?? null;
  if (id) {
    const own = await db.waKbDocument.findFirst({ where: { id, agencyId: a.agencyId, kind: a.kind }, select: { id: true } });
    if (!own) return { ok: false, error: "not_found" };
    await db.waKbDocument.update({ where: { id }, data: { title, rawText, fields: a.fields as object, status: a.status } });
  } else {
    id = (await db.waKbDocument.create({ data: { agencyId: a.agencyId, kind: a.kind, title, rawText, fields: a.fields as object, status: a.status }, select: { id: true } })).id;
  }
  if (a.status === "DRAFT") {
    await db.$executeRaw`DELETE FROM "WaKbChunk" WHERE "documentId" = ${id}`;
    return { ok: true, id, status: "DRAFT" };
  }
  const ingested = await ingestDocument(id);
  if (!ingested.ok) {
    await db.waKbDocument.update({ where: { id }, data: { status: "DRAFT" } });
    await db.$executeRaw`DELETE FROM "WaKbChunk" WHERE "documentId" = ${id}`;
    return { ok: true, id, status: "DRAFT", warning: `Saved as a draft: Zeen could not read it yet (${ingested.error}). Try publishing again.` };
  }
  return { ok: true, id, status: "LIVE" };
}

export async function deleteDoc(agencyId: string, id: string, kind: WaKbDocumentKind): Promise<boolean> {
  const r = await db.waKbDocument.deleteMany({ where: { id, agencyId, kind } });
  return r.count > 0;
}

/** What the editors need besides the document itself: the agency's currency and the FAQs and info cards a trip can point at. */
export async function editorContext(agencyId: string): Promise<{ currency: Currency; faqs: { id: string; title: string }[]; infos: { id: string; title: string }[] }> {
  const [currency, faqs, infos] = await Promise.all([agencyCurrency(agencyId), listDocs(agencyId, "FAQ"), listDocs(agencyId, "INFO")]);
  return { currency, faqs: faqs.map((d) => ({ id: d.id, title: d.title })), infos: infos.map((d) => ({ id: d.id, title: d.title })) };
}

/** Questions customers asked that Zeen could not answer and the owner has not dealt with yet (the badge on Unanswered and in the sidebar). */
export const countOpenUnanswered = (agencyId: string) => db.waUnansweredQuestion.count({ where: { agencyId, status: "OPEN" } });
