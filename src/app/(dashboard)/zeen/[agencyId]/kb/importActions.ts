"use server";

import type { WaKbDocumentKind } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { getOwnedAgency } from "@/lib/whatsapp-umrah/dashboard-data";
import { asVertical } from "@/lib/whatsapp-umrah/vertical";
import { cleanFaq, faqToText, type FaqFields } from "@/lib/zeen/kb/faq";
import { MAX_IMPORT_BYTES, MAX_IMPORT_ROWS, TRIP_NOT_FOUND, decodeSheet, parseCsv, readRows, readSheet, rowIssues, rowTitle, type ImportKind, type ParsedRow } from "@/lib/zeen/kb/import";
import { MAX_COLUMNS, SMART_IMPORT_DAILY_LIMIT, SMART_IMPORT_VERSION, headerRowIndex, mappedCells, mappingProblem, mixesKinds, suggestByName, suggestMapping, type Mapping } from "@/lib/zeen/kb/smart-import";
import { estimateCostCents } from "@/lib/whatsapp-umrah/agent/pipeline";
import { withinCap } from "@/lib/whatsapp-umrah/entitlements";
import { smartImportAllowed } from "@/lib/zeen/plans";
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
/** `retry`: added as a draft only because it couldn't be indexed, so the review offers to publish it again. */
type StoredRow = { rowNumber: number; raw: Record<string, string>; fields: ParsedRow["fields"]; docId?: string; retry?: boolean };
const norm = (s: string) => s.trim().toLowerCase();

export type UploadResult = { ok: true; id: string } | { ok: false; error: string };

type Parsed = ReturnType<typeof readSheet>;

const tripIds = async (agencyId: string) => new Map((await db.waKbDocument.findMany({ where: { agencyId, kind: "TRIP" }, select: { id: true, title: true } })).map((t) => [norm(t.title), t.id]));
const nothingRead = (parsed: Parsed) => parsed.error ?? (parsed.rows.length ? null : parsed.skipped[0] ? `Nothing could be read. Row ${parsed.skipped[0].rowNumber}: ${parsed.skipped[0].reason}.` : "Nothing could be read from that file.");

/** The review rows for a parsed file: duplicates unticked, and the left-out rows kept so the review can say why. */
async function reviewRows(agencyId: string, parsed: Parsed) {
  const existing = await db.waKbDocument.findMany({ where: { agencyId, kind: { in: ["TRIP", "GROUP_PACKAGE", "FAQ", "INFO"] } }, select: { kind: true, title: true } });
  const have = new Set(existing.map((d) => `${d.kind}:${norm(d.title)}`));
  return [
    ...parsed.rows.map((r) => {
      // A second row with the same name in this file is a duplicate too.
      const key = `${KIND[r.kind]}:${norm(rowTitle(r))}`;
      const dup = have.has(key);
      have.add(key);
      return { kind: r.kind as string, data: { rowNumber: r.rowNumber, raw: r.raw, fields: r.fields } as object, issues: dup ? ["Duplicate"] : r.issues, include: !dup };
    }),
    ...parsed.skipped.map((s) => ({ kind: "skipped", data: s as object, issues: [] as string[], include: false })),
  ];
}

/** The text of an uploaded CSV, or why it can't be used. */
async function readUpload(formData: FormData): Promise<{ ok: true; name: string; text: string } | { ok: false; error: string }> {
  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) return { ok: false, error: "Choose a CSV file first." };
  if (file.size > MAX_IMPORT_BYTES) return { ok: false, error: "That file is over 1 MB. Split it into smaller files." };
  if (!/\.csv$/i.test(file.name) && !/csv|text\/plain/.test(file.type)) return { ok: false, error: "Upload a .csv file. In Excel, use File > Save as > CSV UTF-8." };
  return { ok: true, name: file.name.slice(0, 120), text: decodeSheet(new Uint8Array(await file.arrayBuffer())) };
}

/** Reads the uploaded CSV and creates an import waiting for review. */
export async function uploadImportAction(agencyId: string, formData: FormData): Promise<UploadResult> {
  const { agency } = await requireAgency(agencyId);
  const file = await readUpload(formData);
  if (!file.ok) return file;
  const parsed = readSheet(file.text, await tripIds(agency.id));
  const problem = nothingRead(parsed);
  if (problem) return { ok: false, error: problem };
  const created = await db.waImport.create({ data: { agencyId: agency.id, filename: file.name, rows: { create: await reviewRows(agency.id, parsed) } }, select: { id: true } });
  revalidatePath(`/zeen/${agencyId}/kb`);
  return { ok: true, id: created.id };
}

const NOT_IN_PLAN = "Smart import is part of Agency Pro.";
const subscriptionOf = (agencyId: string) => db.waSubscription.findUnique({ where: { agencyId }, select: { plan: true, status: true } });

/** Smart import, step 1 (Agency Pro): the agency's own spreadsheet. AI suggests the column matches; the file waits for the owner
    to approve them. One Groq request, recorded like any other so it counts toward the month's AI budget. */
export async function startSmartImportAction(agencyId: string, formData: FormData): Promise<UploadResult> {
  const { agency } = await requireAgency(agencyId);
  if (!smartImportAllowed(await subscriptionOf(agency.id))) return { ok: false, error: NOT_IN_PLAN };
  const file = await readUpload(formData);
  if (!file.ok) return file;
  const all = parseCsv(file.text);
  const rowsAbove = headerRowIndex(all);
  const cells = all.slice(rowsAbove);
  if (cells.length < 2) return { ok: false, error: "The file needs a row of headings and at least one row below it." };
  if (cells.length - 1 > MAX_IMPORT_ROWS) return { ok: false, error: `That file has more than ${MAX_IMPORT_ROWS} rows. Split it into smaller files.` };
  if (cells[0]!.length > MAX_COLUMNS) return { ok: false, error: `That file has more than ${MAX_COLUMNS} columns. Delete the ones you don't need and try again.` };

  const dayStart = new Date(new Date().setUTCHours(0, 0, 0, 0));
  const [today, cap] = await Promise.all([db.waPromptRun.count({ where: { agencyId: agency.id, promptVersion: SMART_IMPORT_VERSION, createdAt: { gte: dayStart } } }), withinCap(agency.id)]);
  if (today >= SMART_IMPORT_DAILY_LIMIT) return { ok: false, error: `You've run ${SMART_IMPORT_DAILY_LIMIT} Smart imports today, which is the daily limit. It resets tomorrow.` };
  if (cap.limit === "budget") return { ok: false, error: "This month's AI allowance for your plan is used up. You can still import with the template." };

  const result = await suggestMapping(cells);
  // Stage GUARD keeps it out of the Simulator's daily count and the "tested" setup step, which count drafts.
  await db.waPromptRun.create({ data: { agencyId: agency.id, stage: "GUARD", model: result.model, promptVersion: SMART_IMPORT_VERSION, inputTokens: result.inputTokens, outputTokens: result.outputTokens, latencyMs: result.latencyMs, costEstimateCents: estimateCostCents(result.model, result.inputTokens, result.outputTokens), guardsTriggered: [] } });
  if (result.error) console.error("[zeen] smart import suggestion failed", result.error);
  const suggestion = result.suggestion ?? suggestByName(cells[0]!);
  const source = { cells, rowsAbove, suggestion, ai: !!result.suggestion, mixed: !!suggestion.mixed || mixesKinds(cells) };
  const created = await db.waImport.create({ data: { agencyId: agency.id, filename: file.name, status: "MAPPING", rows: { create: [{ kind: "source", data: source as object, include: false }] } }, select: { id: true } });
  revalidatePath(`/zeen/${agencyId}/kb`);
  return { ok: true, id: created.id };
}

/** Smart import, step 2: the approved matches. From here it is an ordinary import waiting for review. */
export async function confirmSmartImportAction(agencyId: string, importId: string, kind: string, mapping: Mapping): Promise<{ ok: true } | { ok: false; error: string }> {
  const { agency } = await requireAgency(agencyId);
  if (!smartImportAllowed(await subscriptionOf(agency.id))) return { ok: false, error: NOT_IN_PLAN };
  const source = await db.waImportRow.findFirst({ where: { importId, kind: "source", import: { id: importId, agencyId: agency.id, status: "MAPPING" } } });
  if (!source) return { ok: false, error: "This import is no longer waiting for matches." };
  const { cells, rowsAbove = 0 } = source.data as unknown as { cells: string[][]; rowsAbove?: number };
  const wrong = mappingProblem(kind, mapping, cells[0]!.length);
  if (wrong) return { ok: false, error: wrong };
  const parsed = readRows(mappedCells(kind as ImportKind, mapping, cells), await tripIds(agency.id), rowsAbove);
  const problem = nothingRead(parsed);
  if (problem) return { ok: false, error: problem };
  const rows = await reviewRows(agency.id, parsed);
  // The status moves first and only once, so a double click can't add the rows twice. The uploaded file is then dropped.
  await db.$transaction(async (tx) => {
    const moved = await tx.waImport.updateMany({ where: { id: importId, agencyId: agency.id, status: "MAPPING" }, data: { status: "REVIEW" } });
    if (moved.count !== 1) return;
    await tx.waImportRow.deleteMany({ where: { importId } });
    await tx.waImportRow.createMany({ data: rows.map((r) => ({ importId, ...r })) });
  });
  revalidatePath(`/zeen/${agencyId}/kb`);
  return { ok: true };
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

/** Creates the knowledge-base document for one row (or saves `id` again) and returns its id. A clean row goes live; a row with a problem is added as a draft. */
async function makeDoc(agencyId: string, row: { kind: string; data: unknown }, forceDraft: boolean, id?: string) {
  const kind = row.kind as ImportKind;
  const stored = row.data as StoredRow;
  const currency = await agencyCurrency(agencyId);
  const issues = rowIssues(kind, stored.fields, stored.raw);
  const status = forceDraft || issues.length ? "DRAFT" : "LIVE";
  if (kind === "trip") {
    const t: TripFields = cleanTrip(stored.fields);
    return saveDoc({ agencyId, id, kind: "TRIP", title: t.name, fields: t, text: tripToText(t, currency), status });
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
    if (!p.baggage && trip) p.baggage = cleanTrip(trip.fields).baggage;
    const unlinked = !!wanted && !trip;
    const saved = await saveDoc({ agencyId, id, kind: "GROUP_PACKAGE", title: p.name, fields: p, text: packageToText(p, currency, trip ? { name: trip.title, nights: cleanTrip(trip.fields).nights } : null), status: unlinked ? "DRAFT" : status });
    if (!saved.ok || !unlinked) return saved;
    return { ...saved, warning: [`"${p.name}" is a draft with no trip link, because the trip "${wanted}" isn't in your knowledge base.`, saved.warning].filter(Boolean).join(" ") };
  }
  if (kind === "faq") {
    const f: FaqFields = cleanFaq(stored.fields);
    return saveDoc({ agencyId, id, kind: "FAQ", title: f.question, fields: f, text: faqToText(f), status });
  }
  const i: InfoFields = cleanInfo(stored.fields);
  return saveDoc({ agencyId, id, kind: "INFO", title: i.title, fields: { ...i, reviewedAt: new Date().toISOString() }, text: infoToText(i), status });
}

/** Adds ONE ticked row (the review screen calls this row by row, so a big import never runs into a time limit). */
export async function addImportRowAction(agencyId: string, importId: string, rowId: string): Promise<{ ok: boolean; status?: "LIVE" | "DRAFT"; error?: string; warning?: string; retry?: boolean }> {
  const { agency } = await requireAgency(agencyId);
  const row = await ownRow(agency.id, importId, rowId);
  if (!row || !row.include) return { ok: false, error: "That row is not selected." };
  const stored = row.data as unknown as StoredRow;
  if (stored.docId) return { ok: true };
  const r = await makeDoc(agency.id, row, false);
  if (!r.ok) return { ok: false, error: r.error };
  await db.waImportRow.update({ where: { id: row.id }, data: { data: { ...stored, docId: r.id, retry: !!r.retry } as object } });
  return { ok: true, status: r.status, warning: r.warning, retry: r.retry };
}

/** "Try again": publishes a row that was added as a draft only because it couldn't be indexed. */
export async function retryImportRowAction(agencyId: string, importId: string, rowId: string): Promise<{ ok: boolean; warning?: string; retry?: boolean; error?: string }> {
  const { agency } = await requireAgency(agencyId);
  const row = await ownRow(agency.id, importId, rowId);
  const stored = row?.data as unknown as StoredRow | undefined;
  if (!row || !stored?.docId || !stored.retry) return { ok: false, error: "That row is not waiting to be published." };
  const r = await makeDoc(agency.id, row, false, stored.docId);
  if (!r.ok) return { ok: false, error: r.error };
  await db.waImportRow.update({ where: { id: row.id }, data: { data: { ...stored, retry: !!r.retry } as object } });
  return { ok: true, warning: r.warning, retry: r.retry };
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
  const gone = await db.waImport.updateMany({ where: { id: importId, agencyId: agency.id, status: { in: ["REVIEW", "MAPPING"] } }, data: { status: "CANCELLED" } });
  // A cancelled Smart import keeps no copy of the uploaded file.
  if (gone.count) await db.waImportRow.deleteMany({ where: { importId, kind: "source" } });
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
