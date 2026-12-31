"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { getOwnedAgency } from "@/lib/whatsapp-umrah/dashboard-data";
import { asVertical } from "@/lib/whatsapp-umrah/vertical";
import { cleanCustomTrips, customTripsProblem } from "@/lib/zeen/kb/custom";
import { cleanFaq, faqToText } from "@/lib/zeen/kb/faq";
import { cleanInfo, infoToText } from "@/lib/zeen/kb/info";
import { cleanPackage, packageToText } from "@/lib/zeen/kb/package";
import { cleanTrip, tripToText } from "@/lib/zeen/kb/trip";
import { agencyCurrency, deleteDoc, resolveUnanswered, saveDoc, setFeatureInterest, type SaveResult } from "@/lib/zeen/kb/store";

/* Server actions for the Zeen travel knowledge base. Each one first proves the signed-in user belongs to this travel agency;
   a document id from the browser is only ever used together with that agency. */

async function requireAgency(agencyId: string) {
  const session = await auth();
  if (!session?.user?.id) redirect("/sign-in");
  const agency = await getOwnedAgency(agencyId, session.user.id);
  if (!agency || asVertical(agency.vertical) !== "travel") throw new Error("not_found");
  return { userId: session.user.id, agency };
}

const refreshKb = (agencyId: string) => revalidatePath(`/zeen/${agencyId}/kb`);

/** The wording of an FAQ or info card the trip points at (cancellation, visas), only if it belongs to this agency. */
async function refText(agencyId: string, id: string | null, kind: "FAQ" | "INFO"): Promise<string | undefined> {
  if (!id) return undefined;
  const d = await db.waKbDocument.findFirst({ where: { id, agencyId, kind }, select: { fields: true, rawText: true } });
  const f = d?.fields as { answer?: string; content?: string } | null;
  return (f?.answer ?? f?.content ?? d?.rawText)?.slice(0, 600);
}

/** Saves a trip. Only the name is needed. `publish` makes it live (Zeen can use it now); otherwise it stays a draft. */
export async function saveTripAction(agencyId: string, id: string | null, input: unknown, publish: boolean): Promise<SaveResult> {
  const { agency } = await requireAgency(agencyId);
  const fields = cleanTrip(input);
  if (!fields.name) return { ok: false, error: "Give the trip a name first." };
  const own = async (ref: string | null, kind: "FAQ" | "INFO") => (ref && (await db.waKbDocument.findFirst({ where: { id: ref, agencyId, kind }, select: { id: true } })) ? ref : null);
  fields.cancellationRef = await own(fields.cancellationRef, "FAQ");
  fields.visaRef = await own(fields.visaRef, "INFO");
  const text = tripToText(fields, await agencyCurrency(agency.id), { cancellation: await refText(agency.id, fields.cancellationRef, "FAQ"), visa: await refText(agency.id, fields.visaRef, "INFO") });
  const result = await saveDoc({ agencyId: agency.id, kind: "TRIP", id, title: fields.name, fields, text, status: publish ? "LIVE" : "DRAFT" });
  if (result.ok) refreshKb(agencyId);
  return result;
}

export async function deleteTripAction(agencyId: string, id: string): Promise<boolean> {
  const { agency } = await requireAgency(agencyId);
  const ok = await deleteDoc(agency.id, id, "TRIP");
  refreshKb(agencyId);
  return ok;
}

/** Saves a package. Only the name is needed. The trip it is based on must belong to this agency. */
export async function savePackageAction(agencyId: string, id: string | null, input: unknown, publish: boolean): Promise<SaveResult> {
  const { agency } = await requireAgency(agencyId);
  const fields = cleanPackage(input);
  if (!fields.name) return { ok: false, error: "Give the package a name first." };
  const trip = fields.tripRef ? await db.waKbDocument.findFirst({ where: { id: fields.tripRef, agencyId: agency.id, kind: "TRIP" }, select: { id: true, title: true, fields: true } }) : null;
  fields.tripRef = trip?.id ?? null;
  const tripFields = trip ? cleanTrip(trip.fields) : null;
  const text = packageToText(fields, await agencyCurrency(agency.id), trip ? { name: trip.title, nights: tripFields?.nights ?? null } : null);
  const result = await saveDoc({ agencyId: agency.id, kind: "GROUP_PACKAGE", id, title: fields.name, fields, text, status: publish ? "LIVE" : "DRAFT" });
  if (result.ok) refreshKb(agencyId);
  return result;
}

export async function deletePackageAction(agencyId: string, id: string): Promise<boolean> {
  const { agency } = await requireAgency(agencyId);
  const ok = await deleteDoc(agency.id, id, "GROUP_PACKAGE");
  refreshKb(agencyId);
  return ok;
}

/** Saves an FAQ. The question and the answer are needed. Going live from an unanswered question clears that question from the list. */
export async function saveFaqAction(agencyId: string, id: string | null, input: unknown, publish: boolean, fromUnansweredId?: string | null): Promise<SaveResult> {
  const { agency } = await requireAgency(agencyId);
  const fields = cleanFaq(input);
  if (!fields.question) return { ok: false, error: "Write the question first." };
  if (publish && !fields.answer) return { ok: false, error: "Write the answer before it goes live." };
  const scope = fields.scope === "only" && fields.only.length ? await db.waKbDocument.findMany({ where: { id: { in: fields.only }, agencyId: agency.id, kind: { in: ["TRIP", "GROUP_PACKAGE"] } }, select: { id: true, title: true } }) : [];
  fields.only = scope.map((d) => d.id);
  const result = await saveDoc({ agencyId: agency.id, kind: "FAQ", id, title: fields.question, fields, text: faqToText(fields, scope.map((d) => d.title)), status: publish ? "LIVE" : "DRAFT" });
  if (result.ok && result.status === "LIVE" && fromUnansweredId) await resolveUnanswered(agency.id, fromUnansweredId, "SAVED", result.id);
  if (result.ok) refreshKb(agencyId);
  return result;
}

export async function deleteFaqAction(agencyId: string, id: string): Promise<boolean> {
  const { agency } = await requireAgency(agencyId);
  const ok = await deleteDoc(agency.id, id, "FAQ");
  refreshKb(agencyId);
  return ok;
}

/** Saves a general-info card. The title is needed; the review reminder counts from this save. */
export async function saveInfoAction(agencyId: string, id: string | null, input: unknown, publish: boolean): Promise<SaveResult> {
  const { agency } = await requireAgency(agencyId);
  const fields = cleanInfo(input);
  if (!fields.title) return { ok: false, error: "Give it a title first." };
  if (publish && !fields.content) return { ok: false, error: "Write the content before it goes live." };
  fields.reviewedAt = new Date().toISOString();
  const result = await saveDoc({ agencyId: agency.id, kind: "INFO", id, title: fields.title, fields, text: infoToText(fields), status: publish ? "LIVE" : "DRAFT" });
  if (result.ok) refreshKb(agencyId);
  return result;
}

export async function deleteInfoAction(agencyId: string, id: string): Promise<boolean> {
  const { agency } = await requireAgency(agencyId);
  const ok = await deleteDoc(agency.id, id, "INFO");
  refreshKb(agencyId);
  return ok;
}

/** From the Unanswered list: the owner writes the answer once, and it becomes a live FAQ (or an info card) and leaves the list. */
export async function answerUnansweredAction(agencyId: string, questionId: string, answer: string, as: "faq" | "info"): Promise<SaveResult> {
  const { agency } = await requireAgency(agencyId);
  const q = await db.waUnansweredQuestion.findFirst({ where: { id: questionId, agencyId: agency.id, status: "OPEN" } });
  if (!q) return { ok: false, error: "That question has already been dealt with." };
  const text = answer.trim();
  if (!text) return { ok: false, error: "Write the answer first." };
  const result = as === "faq" ? await saveFaqAction(agencyId, null, { ...cleanFaq({ question: q.question, answer: text }) }, true, q.id) : await saveInfoAction(agencyId, null, { type: "other", title: q.question, content: text, useWhen: q.question }, true);
  if (result.ok && result.status === "LIVE" && as === "info") await resolveUnanswered(agency.id, q.id, "SAVED", result.id);
  if (result.ok) refreshKb(agencyId);
  return result;
}

export async function dismissUnansweredAction(agencyId: string, questionId: string): Promise<void> {
  const { agency } = await requireAgency(agencyId);
  await resolveUnanswered(agency.id, questionId, "DISMISSED");
  refreshKb(agencyId);
}

const FEATURES = ["website_import", "pdf_import", "pdf_attachments"] as const;

/** The "Would you use this?" vote on a coming-soon feature. `answer: null` takes the vote back. */
/** Saves how the agency plans trips from scratch. It can be saved half filled in, but only switched on when it is complete. */
export async function saveCustomTripsAction(agencyId: string, input: unknown): Promise<{ ok: true } | { ok: false; error: string }> {
  const { agency } = await requireAgency(agencyId);
  const customTrips = cleanCustomTrips(input);
  const problem = customTrips.on ? customTripsProblem(customTrips) : null;
  if (problem) return { ok: false, error: problem };
  await db.waAgentSettings.upsert({ where: { agencyId: agency.id }, create: { agencyId: agency.id, customTrips }, update: { customTrips } });
  refreshKb(agencyId);
  return { ok: true };
}

export async function voteFeatureAction(agencyId: string, feature: string, answer: "YES" | "NO" | null): Promise<void> {
  const { agency, userId } = await requireAgency(agencyId);
  if (!(FEATURES as readonly string[]).includes(feature)) throw new Error("unknown_feature");
  await setFeatureInterest(agency.id, userId, feature, answer);
  refreshKb(agencyId);
}
