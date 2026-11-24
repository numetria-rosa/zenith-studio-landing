"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { getOwnedAgency } from "@/lib/whatsapp-umrah/dashboard-data";
import { asVertical } from "@/lib/whatsapp-umrah/vertical";
import { cleanPackage, packageToText } from "@/lib/zeen/kb/package";
import { cleanTrip, tripToText } from "@/lib/zeen/kb/trip";
import { agencyCurrency, deleteDoc, saveDoc, type SaveResult } from "@/lib/zeen/kb/store";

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
