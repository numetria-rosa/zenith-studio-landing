import type { WaKbDocumentKind, WaKbStatus } from "@prisma/client";
import { db } from "@/lib/db";
import { ingestDocument } from "@/lib/whatsapp-umrah/kb/ingest";
import { currencyForWhopPlanId } from "@/lib/whatsapp-umrah/whop-plans";
import { zeenPlan } from "../plans";
import type { Currency } from "./money";

/* Reading and writing the Zeen travel knowledge base. Every query is filtered by agencyId; a document id from the browser is
   only ever used together with the agency the signed-in owner belongs to. A LIVE document is chunked and embedded for the
   agent; a DRAFT has no chunks, so the agent never sees it. */

export type KbDoc<F = unknown> = { id: string; kind: WaKbDocumentKind; title: string; status: WaKbStatus; fields: F; updatedAt: Date };

export async function listDocs<F = unknown>(agencyId: string, kind: WaKbDocumentKind): Promise<KbDoc<F>[]> {
  const rows = await db.waKbDocument.findMany({ where: { agencyId, kind }, orderBy: { createdAt: "asc" }, select: { id: true, kind: true, title: true, status: true, fields: true, updatedAt: true } });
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

/** `retry`: saved as a draft only because it couldn't be indexed just now; publishing it again later will work. */
export type SaveResult = { ok: true; id: string; status: WaKbStatus; warning?: string; retry?: boolean } | { ok: false; error: string };

/** What the owner is told when an item can't be indexed. The service's own message is logged, never shown. */
export function indexingWarning(title: string, error: string): string {
  const why = /^429\b/.test(error) ? "the search service is at its limit right now. Wait a minute, then try again." : "it couldn't be prepared for Zeen just now. Try again in a few minutes.";
  return `"${title}" is saved as a draft, so Zeen doesn't use it yet: ${why}`;
}

/** Creates or updates one document. LIVE: re-chunked and embedded now (a failure is returned, and the document is kept as a draft so
    nothing half-saved is live). DRAFT: any old chunks are removed so the agent stops using it. */
export async function saveDoc(a: { agencyId: string; kind: WaKbDocumentKind; id?: string | null; title: string; fields: object; text: string; status: WaKbStatus }): Promise<SaveResult> {
  const title = a.title.trim() || "Untitled";
  const rawText = a.text.trim() || title;
  let id = a.id ?? null;
  const own = id ? await db.waKbDocument.findFirst({ where: { id, agencyId: a.agencyId, kind: a.kind }, select: { status: true } }) : null;
  if (id && !own) return { ok: false, error: "not_found" };
  // Going live counts against the plan. One that is already live can always be edited.
  const full = a.status === "LIVE" && own?.status !== "LIVE" ? await catalogueFull(a.agencyId, a.kind) : null;
  const status: WaKbStatus = full ? "DRAFT" : a.status;
  if (id) await db.waKbDocument.update({ where: { id }, data: { title, rawText, fields: a.fields as object, status } });
  else id = (await db.waKbDocument.create({ data: { agencyId: a.agencyId, kind: a.kind, title, rawText, fields: a.fields as object, status }, select: { id: true } })).id;
  if (status === "DRAFT") {
    await db.$executeRaw`DELETE FROM "WaKbChunk" WHERE "documentId" = ${id}`;
    return { ok: true, id, status: "DRAFT", ...(full ? { warning: full } : {}) };
  }
  const ingested = await ingestDocument(id);
  if (!ingested.ok) {
    await db.waKbDocument.update({ where: { id }, data: { status: "DRAFT" } });
    await db.$executeRaw`DELETE FROM "WaKbChunk" WHERE "documentId" = ${id}`;
    console.error("[zeen] indexing failed", ingested.error);
    return { ok: true, id, status: "DRAFT", warning: indexingWarning(title, ingested.error), retry: true };
  }
  return { ok: true, id, status: "LIVE" };
}

const CATALOGUE_KINDS: WaKbDocumentKind[] = ["TRIP", "GROUP_PACKAGE"];

/* ponytail: two publishes at the very same moment could both get the last place; lock the agency row if that ever matters. */
async function catalogueFull(agencyId: string, kind: WaKbDocumentKind): Promise<string | null> {
  if (!CATALOGUE_KINDS.includes(kind)) return null;
  const [sub, live] = await Promise.all([db.waSubscription.findUnique({ where: { agencyId }, select: { plan: true } }), db.waKbDocument.count({ where: { agencyId, status: "LIVE", kind: { in: CATALOGUE_KINDS } } })]);
  const { name, catalogue } = zeenPlan(sub?.plan);
  return live < catalogue ? null : `Saved as a draft: the ${name} plan allows ${catalogue} live trips and group packages, and all ${catalogue} are in use. Move one to draft to publish this one.`;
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

/** How many AI replies each knowledge-base document was behind since a date: { documentId: count }. */
export async function kbUseCounts(agencyId: string, since: Date): Promise<Record<string, number>> {
  const rows = await db.$queryRaw<{ doc: string; n: bigint }[]>`
    SELECT d AS doc, count(*)::bigint AS n
    FROM "WaMessage" m, unnest(m."sourceDocIds") AS d
    WHERE m."agencyId" = ${agencyId} AND m."sender"::text = 'AI' AND m."createdAt" >= ${since}
    GROUP BY d`;
  return Object.fromEntries(rows.map((r) => [r.doc, Number(r.n)]));
}

export const startOfMonth = (now = new Date()) => new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));

/** Open unanswered questions, most asked first. */
export const listOpenUnanswered = (agencyId: string) => db.waUnansweredQuestion.findMany({ where: { agencyId, status: "OPEN" }, orderBy: [{ count: "desc" }, { lastAskedAt: "desc" }], take: 200 });

/** Marks an unanswered question as dealt with (saved as a FAQ or info card, or dismissed). Only this agency's own. */
export async function resolveUnanswered(agencyId: string, id: string, status: "SAVED" | "DISMISSED", documentId?: string) {
  return db.waUnansweredQuestion.updateMany({ where: { id, agencyId, status: "OPEN" }, data: { status, documentId: documentId ?? null, resolvedAt: new Date() } });
}

/** The "Would you use this?" vote: one current answer per agency and feature. `null` takes it back (Undo). */
export async function setFeatureInterest(agencyId: string, userId: string, feature: string, answer: "YES" | "NO" | null) {
  if (answer === null) return db.waFeatureInterest.deleteMany({ where: { agencyId, feature } });
  return db.waFeatureInterest.upsert({ where: { agencyId_feature: { agencyId, feature } }, create: { agencyId, userId, feature, answer }, update: { answer, userId } });
}

export async function featureVotes(agencyId: string): Promise<Record<string, "YES" | "NO">> {
  const rows = await db.waFeatureInterest.findMany({ where: { agencyId }, select: { feature: true, answer: true } });
  return Object.fromEntries(rows.map((r) => [r.feature, r.answer === "YES" ? "YES" : "NO"]));
}
