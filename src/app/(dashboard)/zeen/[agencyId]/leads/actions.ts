"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { logWaAuditEvent } from "@/lib/whatsapp-umrah/audit";
import { requireTravelMember, type ActionDone } from "@/lib/zeen/access";
import { isStage, type Stage } from "@/lib/zeen/leads";

/* The sales pipeline. Every change of stage is written to the lead's history, which is what the booking numbers are counted from. */

const refresh = (agencyId: string) => revalidatePath(`/zeen/${agencyId}`, "layout");
const MAX_VALUE = 10_000_000;

export async function setLeadStageAction(agencyId: string, leadId: string, stage: Stage): Promise<ActionDone> {
  const { agency } = await requireTravelMember(agencyId);
  if (!isStage(stage)) return { ok: false, error: "Unknown stage." };
  const lead = await db.waLead.findFirst({ where: { id: leadId, agencyId: agency.id }, select: { id: true, stage: true, status: true } });
  if (!lead) return { ok: false, error: "That lead no longer exists." };
  if (lead.stage === stage) return { ok: true };
  // The agent's own view follows the end of the sale, and re-opening a closed lead brings it back to Qualified.
  const status = stage === "BOOKED" ? "WON" : stage === "LOST" ? "LOST" : lead.status === "WON" || lead.status === "LOST" ? "QUALIFIED" : lead.status;
  await db.$transaction([
    db.waLead.update({ where: { id: lead.id }, data: { stage, status } }),
    db.waLeadEvent.create({ data: { leadId: lead.id, type: "stage_changed", detail: stage } }),
  ]);
  refresh(agencyId);
  return { ok: true };
}

export async function updateLeadAction(agencyId: string, leadId: string, patch: { value: number | null; ownerId: string | null; followUpAt: string | null }): Promise<ActionDone> {
  const { agency } = await requireTravelMember(agencyId);
  const value = patch.value === null ? null : Math.round(Number(patch.value));
  if (value !== null && !(value >= 0 && value <= MAX_VALUE)) return { ok: false, error: "Enter the value as a number." };
  if (patch.ownerId && !(await db.waMembership.findFirst({ where: { agencyId: agency.id, userId: patch.ownerId }, select: { id: true } }))) return { ok: false, error: "That person is not on your team." };
  const follow = patch.followUpAt ? new Date(patch.followUpAt) : null;
  if (follow && Number.isNaN(follow.getTime())) return { ok: false, error: "That date could not be read." };
  const r = await db.waLead.updateMany({ where: { id: leadId, agencyId: agency.id }, data: { value, ownerId: patch.ownerId, followUpAt: follow } });
  if (r.count === 0) return { ok: false, error: "That lead no longer exists." };
  refresh(agencyId);
  return { ok: true };
}

export type NewLead = { name: string; phone: string; destination: string; tripType: string; travelDates: string; travelers: string; value: string; stage: Stage };

/** "+ Add lead": someone the team heard from elsewhere. It is tied to their WhatsApp number, so their messages land on the same lead. */
export async function addLeadAction(agencyId: string, input: NewLead): Promise<ActionDone> {
  const { agency, userId } = await requireTravelMember(agencyId);
  const name = input.name.trim().slice(0, 80);
  const phone = input.phone.replace(/[\s()+-]/g, "").replace(/^00/, "");
  if (!name) return { ok: false, error: "Add the customer's name." };
  if (!/^[1-9]\d{7,14}$/.test(phone)) return { ok: false, error: "Enter the WhatsApp number with its country code, for example +44 7700 900123." };
  const travelers = input.travelers.trim() ? Number(input.travelers) : null;
  if (travelers !== null && !(Number.isInteger(travelers) && travelers > 0 && travelers <= 200)) return { ok: false, error: "Travellers must be a whole number." };
  const value = input.value.trim() ? Math.round(Number(input.value.replace(/AED|SAR|SEK|kr(?:onor)?|[£$€,\s]/g, ""))) : null;
  if (value !== null && !(value >= 0 && value <= MAX_VALUE)) return { ok: false, error: "Enter the value as a number." };
  const stage = isStage(input.stage) ? input.stage : "NEW";

  const contact = await db.waContact.upsert({ where: { agencyId_phone: { agencyId: agency.id, phone } }, update: {}, create: { agencyId: agency.id, phone, name }, select: { id: true } });
  const conversation =
    (await db.waConversation.findFirst({ where: { agencyId: agency.id, contactId: contact.id, status: { not: "CLOSED" } }, orderBy: { createdAt: "desc" }, select: { id: true } })) ??
    (await db.waConversation.create({ data: { agencyId: agency.id, contactId: contact.id, status: "AI" }, select: { id: true } }));
  const lead = await db.waLead.create({
    data: { agencyId: agency.id, conversationId: conversation.id, contactId: contact.id, stage, ownerId: userId, destination: input.destination.trim().slice(0, 120) || null, tripType: input.tripType.trim().slice(0, 60) || null, travelDates: input.travelDates.trim().slice(0, 80) || null, travelers, value },
    select: { id: true },
  });
  await db.waLeadEvent.create({ data: { leadId: lead.id, type: "stage_changed", detail: stage } });
  await logWaAuditEvent(agency.id, userId, "lead_added_by_hand", { leadId: lead.id });
  refresh(agencyId);
  return { ok: true };
}
