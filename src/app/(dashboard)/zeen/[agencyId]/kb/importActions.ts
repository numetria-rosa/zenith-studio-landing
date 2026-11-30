"use server";

import type { WaKbDocumentKind } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { getOwnedAgency } from "@/lib/whatsapp-umrah/dashboard-data";
import { asVertical } from "@/lib/whatsapp-umrah/vertical";
import { cleanFaq, faqToText, type FaqFields } from "@/lib/zeen/kb/faq";
import { MAX_IMPORT_BYTES, TRIP_NOT_FOUND, decodeSheet, readSheet, rowIssues, rowTitle, type ImportKind, type ParsedRow } from "@/lib/zeen/kb/import";
import { cleanInfo, infoToText, type InfoFields } from "@/lib/zeen/kb/info";
import { cleanPackage, packageToText, type PackageFields } from "@/lib/zeen/kb/package";
import { agencyCurrency, saveDoc } from "@/lib/zeen/kb/store";
import { cleanTrip, tripToText, type TripFields } from "@/lib/zeen/kb/trip";

/* The spreadsheet import: upload a CSV, review every row, then add the ones you ticked. Nothing is used by Zeen until a row is added;
   a row with a problem is added as a draft. Each action proves the user belongs to this travel agency first. */

async function requireAgency(agencyId: string) {
  const session = await auth();
  if (!session?.user?.id) redirect("/sign-in");
  const agency = await getOwnedAgency(agencyId, session.user.id);
  if (!agency || asVertical(agency.vertical) !== "travel") throw new Error("not_found");
  return { agency };
}

const KIND: Record<ImportKind, WaKbDocumentKind> = { trip: "TRIP", package: "GROUP_PACKAGE", faq: "FAQ", info: "INFO" };
type StoredRow = { rowNumber: number; raw: Record<string, string>; fields: ParsedRow["fields"]; docId?: string };
const norm = (s: string) => s.trim().toLowerCase();

export type UploadResult = { ok: true; id: string } | { ok: false; error: string };

/** Reads the uploaded CSV and creates an import waiting for review. */
export async function uploadImportAction(agencyId: string, formData: FormData): Promise<UploadResult> {
  const { agency } = await requireAgency(agencyId);
  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) return { ok: false, error: "Choose a CSV file first." };
  if (file.size > MAX_IMPORT_BYTES) return { ok: false, error: "That file is over 1 MB. Split it into smaller files." };
  if (!/\.csv$/i.test(file.name) && !/csv|text\/plain/.test(file.type)) return { ok: false, error: "Upload a .csv file. In Excel, use File > Save as > CSV UTF-8." };
  const trips = await db.waKbDocument.findMany({ where: { agencyId: agency.id, kind: "TRIP" }, select: { id: true, title: true } });
  const parsed = readSheet(decodeSheet(new Uint8Array(await file.arrayBuffer())), new Map(trips.map((t) => [norm(t.title), t.id])));
  if (parsed.error) return { ok: false, error: parsed.error };
  if (parsed.rows.length === 0) return { ok: false, error: parsed.skipped[0] ? `Nothing could be read. Row ${parsed.skipped[0].rowNumber}: ${parsed.skipped[0].reason}.` : "Nothing could be read from that file." };
  const existing = await db.waKbDocument.findMany({ where: { agencyId: agency.id, kind: { in: ["TRIP", "GROUP_PACKAGE", "FAQ", "INFO"] } }, select: { kind: true, title: true } });
  const have = new Set(existing.map((d) => `${d.kind}:${norm(d.title)}`));
  const created = await db.waImport.create({
    data: {
      agencyId: agency.id,
      filename: file.name.slice(0, 120),
      rows: { create: [
        ...parsed.rows.map((r) => {
          // A second row with the same name in this file is a duplicate too.
          const key = `${KIND[r.kind]}:${norm(rowTitle(r))}`;
          const dup = have.has(key);
          have.add(key);
          return { kind: r.kind as string, data: { rowNumber: r.rowNumber, raw: r.raw, fields: r.fields } as object, issues: dup ? ["Duplicate"] : r.issues, include: !dup };
        }),
        // Kept so the review can say which rows were left out, and why.
        ...parsed.skipped.map((s) => ({ kind: "skipped", data: s as object, issues: [] as string[], include: false })),
      ] },
    },
    select: { id: true },
  });
  revalidatePath(`/zeen/${agencyId}/kb`);
  return { ok: true, id: created.id };
}

async function ownRow(agencyId: string, importId: string, rowId: string) {
  return db.waImportRow.findFirst({ where: { id: rowId, importId, kind: { not: "skipped" }, import: { id: importId, agencyId, status: "REVIEW" } } });
}

export async function toggleImportRowAction(agencyId: string, importId: string, rowId: string, include: boolean): Promise<void> {
  const { agency } = await requireAgency(agencyId);
  const row = await ownRow(agency.id, importId, rowId);
  if (row) await db.waImportRow.update({ where: { id: row.id }, data: { include } });
}

/** The quick fix on the review screen: change the name, nights or price (or an FAQ's wording) and the row is re-checked. */
export async function fixImportRowAction(agencyId: string, importId: string, rowId: string, patch: Record<string, unknown>): Promise<{ issues: string[] }> {
  const { agency } = await requireAgency(agencyId);
  const row = await ownRow(agency.id, importId, rowId);
  if (!row) return { issues: [] };
  const stored = row.data as unknown as StoredRow;
  const kind = row.kind as ImportKind;
  let fields: ParsedRow["fields"];
  if (kind === "trip") {
    const t = cleanTrip(stored.fields);
    const price = patch.price !== undefined ? patch.price : t.seasons.find((s) => s.adult !== null)?.adult ?? null;
    fields = cleanTrip({ ...t, name: patch.name ?? t.name, nights: patch.nights ?? t.nights, seasons: price === "" || price === null ? t.seasons.filter((s) => s.adult === null) : [{ ...(t.seasons[0] ?? { name: "Standard", dates: "", child: null, single: null }), name: t.seasons[0]?.name || "Standard", adult: price }, ...t.seasons.slice(1)] });
  } else if (kind === "package") {
    const p = cleanPackage(stored.fields);
    fields = cleanPackage({ ...p, name: patch.name ?? p.name, total: patch.price !== undefined ? patch.price : p.total });
  } else if (kind === "faq") {
    const f = cleanFaq(stored.fields);
    fields = cleanFaq({ ...f, question: patch.name ?? f.question, answer: patch.answer ?? f.answer });
  } else {
    const i = cleanInfo(stored.fields);
    fields = cleanInfo({ ...i, title: patch.name ?? i.title, content: patch.answer ?? i.content });
  }
  const issues = rowIssues(kind, fields, stored.raw);
  if ((row.issues as string[] | null)?.includes(TRIP_NOT_FOUND)) issues.push(TRIP_NOT_FOUND);
  const dup = (row.issues as string[] | null)?.includes("Duplicate") && norm(rowTitle({ kind, fields })) === norm(rowTitle({ kind, fields: stored.fields }));
  await db.waImportRow.update({ where: { id: row.id }, data: { data: { ...stored, fields } as object, issues: dup ? ["Duplicate"] : issues } });
  return { issues: dup ? ["Duplicate"] : issues };
}

/** Creates the knowledge-base document for one row and returns its id. A clean row goes live; a row with a problem is added as a draft. */
async function makeDoc(agencyId: string, row: { kind: string; data: unknown }, forceDraft: boolean) {
  const kind = row.kind as ImportKind;
  const stored = row.data as StoredRow;
  const currency = await agencyCurrency(agencyId);
  const issues = rowIssues(kind, stored.fields, stored.raw);
  const status = forceDraft || issues.length ? "DRAFT" : "LIVE";
  if (kind === "trip") {
    const t: TripFields = cleanTrip(stored.fields);
    return saveDoc({ agencyId, kind: "TRIP", title: t.name, fields: t, text: tripToText(t, currency), status });
  }
  if (kind === "package") {
    const p: PackageFields = cleanPackage(stored.fields);
    // The named trip may have been added a moment ago from the same file, so it is looked up by name now.
    const wanted = stored.raw.trip_name?.trim();
    const select = { id: true, title: true, fields: true };
    const trip =
      (p.tripRef ? await db.waKbDocument.findFirst({ where: { id: p.tripRef, agencyId, kind: "TRIP" }, select }) : null) ??
      (wanted ? await db.waKbDocument.findFirst({ where: { agencyId, kind: "TRIP", title: { equals: wanted, mode: "insensitive" } }, select }) : null);
    p.tripRef = trip?.id ?? null;
    const unlinked = !!wanted && !trip;
    const saved = await saveDoc({ agencyId, kind: "GROUP_PACKAGE", title: p.name, fields: p, text: packageToText(p, currency, trip ? { name: trip.title, nights: cleanTrip(trip.fields).nights } : null), status: unlinked ? "DRAFT" : status });
    if (!saved.ok || !unlinked) return saved;
    return { ...saved, warning: [`"${p.name}" is a draft with no trip link, because the trip "${wanted}" isn't in your knowledge base.`, saved.warning].filter(Boolean).join(" ") };
  }
  if (kind === "faq") {
    const f: FaqFields = cleanFaq(stored.fields);
    return saveDoc({ agencyId, kind: "FAQ", title: f.question, fields: f, text: faqToText(f), status });
  }
  const i: InfoFields = cleanInfo(stored.fields);
  return saveDoc({ agencyId, kind: "INFO", title: i.title, fields: { ...i, reviewedAt: new Date().toISOString() }, text: infoToText(i), status });
}

/** Adds ONE ticked row (the review screen calls this row by row, so a big import never runs into a time limit). */
export async function addImportRowAction(agencyId: string, importId: string, rowId: string): Promise<{ ok: boolean; status?: "LIVE" | "DRAFT"; error?: string; warning?: string }> {
  const { agency } = await requireAgency(agencyId);
  const row = await ownRow(agency.id, importId, rowId);
  if (!row || !row.include) return { ok: false, error: "That row is not selected." };
  const stored = row.data as unknown as StoredRow;
  if (stored.docId) return { ok: true };
  const r = await makeDoc(agency.id, row, false);
  if (!r.ok) return { ok: false, error: r.error };
  await db.waImportRow.update({ where: { id: row.id }, data: { data: { ...stored, docId: r.id } as object } });
  return { ok: true, status: r.status, warning: r.warning };
}

/** Closes the import once its rows are added. */
export async function finishImportAction(agencyId: string, importId: string): Promise<void> {
  const { agency } = await requireAgency(agencyId);
  const rows = await db.waImportRow.findMany({ where: { importId, import: { agencyId: agency.id } }, select: { data: true } });
  const added = rows.filter((r) => (r.data as unknown as StoredRow).docId).length;
  await db.waImport.updateMany({ where: { id: importId, agencyId: agency.id, status: "REVIEW" }, data: { status: "DONE", appliedAt: new Date(), addedCount: added } });
  revalidatePath(`/zeen/${agencyId}/kb`);
}

export async function discardImportAction(agencyId: string, importId: string): Promise<void> {
  const { agency } = await requireAgency(agencyId);
  await db.waImport.updateMany({ where: { id: importId, agencyId: agency.id, status: "REVIEW" }, data: { status: "CANCELLED" } });
  revalidatePath(`/zeen/${agencyId}/kb`);
}

/** "Open full editor": adds the row as a draft and returns where to edit it. */
export async function openImportRowInEditorAction(agencyId: string, importId: string, rowId: string): Promise<{ ok: true; url: string } | { ok: false; error: string }> {
  const { agency } = await requireAgency(agencyId);
  const row = await ownRow(agency.id, importId, rowId);
  if (!row) return { ok: false, error: "not_found" };
  const stored = row.data as unknown as StoredRow;
  let docId = stored.docId;
  if (!docId) {
    const r = await makeDoc(agency.id, row, true);
    if (!r.ok) return { ok: false, error: r.error };
    docId = r.id;
    await db.waImportRow.update({ where: { id: row.id }, data: { data: { ...stored, docId } as object } });
  }
  const path = { trip: "trips", package: "packages", faq: "faqs", info: "info" }[row.kind as ImportKind];
  return { ok: true, url: `/zeen/${agencyId}/kb/${path}/${docId}/edit` };
}
