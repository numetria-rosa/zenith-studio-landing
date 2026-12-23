import { db } from "@/lib/db";
import { isWaitingOnPerson } from "@/lib/whatsapp-umrah/handoff-alerts";
import { resolveTimezone } from "@/lib/whatsapp-umrah/timezone";
import { marketForWhopPlanId } from "@/lib/whatsapp-umrah/whop-plans";
import { cleanTrip, type TripFields } from "./kb/trip";
import { leadFlag, type LeadFlag, type Stage } from "./leads";
import { AVATAR_COLORS, initialOf } from "./shell";

/* Reading the Zeen travel inbox and pipeline. Every query is filtered by agencyId. */

export const customerName = (c: { name: string | null; phone: string }) => c.name?.trim() || `+${c.phone.replace(/^\+/, "")}`;

/** A stable colour for a person's initial circle. */
const CIRCLE = ["#3DDC97", "#C7B0FF", "#FFD27A", "#9BDDFF", "#FF9BB0", "#7FF0BD"];
export function colorFor(id: string): string {
  let n = 0;
  for (let i = 0; i < id.length; i++) n = (n * 31 + id.charCodeAt(i)) >>> 0;
  return CIRCLE[n % CIRCLE.length]!;
}

export async function agencyTimezone(agencyId: string): Promise<string> {
  const a = await db.waAgency.findUnique({ where: { id: agencyId }, select: { agentSettings: { select: { timezone: true } }, subscription: { select: { whopPlanId: true } } } });
  return resolveTimezone(a?.agentSettings?.timezone, marketForWhopPlanId(a?.subscription?.whopPlanId)?.market);
}

export type Teammate = { userId: string; name: string; initial: string; color: string };

export async function teamMembers(agencyId: string): Promise<Teammate[]> {
  const rows = await db.waMembership.findMany({ where: { agencyId }, orderBy: { createdAt: "asc" }, select: { userId: true, user: { select: { name: true, email: true } } } });
  return rows.map((m, i) => ({ userId: m.userId, name: m.user.name?.trim() || m.user.email?.split("@")[0] || "Teammate", initial: initialOf(m.user.name, m.user.email), color: AVATAR_COLORS[i % AVATAR_COLORS.length]! }));
}

export type TripIndex = { title: string; fields: TripFields }[];

export async function liveTrips(agencyId: string): Promise<TripIndex> {
  const rows = await db.waKbDocument.findMany({ where: { agencyId, kind: "TRIP" }, select: { title: true, fields: true } });
  return rows.map((r) => ({ title: r.title, fields: cleanTrip(r.fields) }));
}

/** The destination and trip type to show for a lead: what is set on it, else the trip it names, else the words the customer used. */
export function leadPlace(l: { destination: string | null; tripType: string | null; packagePreference: string | null }, trips: TripIndex): { destination: string | null; tripType: string | null; trip: string | null } {
  const wanted = l.packagePreference?.trim().toLowerCase();
  const match = wanted ? trips.find((t) => t.title.toLowerCase() === wanted) ?? trips.find((t) => t.title.toLowerCase().includes(wanted) || wanted.includes(t.title.toLowerCase())) : undefined;
  return {
    destination: l.destination ?? match?.fields.destination.split(",")[0]?.trim() ?? l.packagePreference ?? null,
    tripType: l.tripType ?? match?.fields.types[0] ?? null,
    trip: match?.title ?? l.packagePreference ?? null,
  };
}

const lastHumanReply = { where: { direction: "OUT" as const, sender: "HUMAN" as const }, orderBy: { createdAt: "desc" as const }, take: 1, select: { createdAt: true } };

export type LeadCard = {
  id: string;
  conversationId: string;
  name: string;
  color: string;
  stage: Stage;
  hot: boolean;
  destination: string | null;
  tripType: string | null;
  travelDates: string | null;
  travelers: number | null;
  value: number | null;
  budget: number | null;
  ownerId: string | null;
  flag: LeadFlag | null;
  updatedAt: string;
};

export async function listLeadCards(agencyId: string, now = new Date()): Promise<LeadCard[]> {
  const [rows, trips, timeZone] = await Promise.all([
    db.waLead.findMany({
      where: { agencyId },
      orderBy: { updatedAt: "desc" },
      take: 500,
      include: { contact: { select: { name: true, phone: true } }, conversation: { select: { status: true, lastCustomerMessageAt: true, messages: lastHumanReply } } },
    }),
    liveTrips(agencyId),
    agencyTimezone(agencyId),
  ]);
  return rows.map((l) => {
    const place = leadPlace(l, trips);
    const waiting = isWaitingOnPerson({ status: l.conversation.status, lastCustomerMessageAt: l.conversation.lastCustomerMessageAt, lastHumanReplyAt: l.conversation.messages[0]?.createdAt ?? null });
    return {
      id: l.id,
      conversationId: l.conversationId,
      name: customerName(l.contact),
      color: colorFor(l.contactId),
      stage: l.stage,
      hot: l.status === "HOT",
      destination: place.destination,
      tripType: place.tripType,
      travelDates: l.travelDates,
      travelers: l.travelers,
      value: l.value,
      budget: l.budgetGbp,
      ownerId: l.ownerId,
      flag: leadFlag({ stage: l.stage, followUpAt: l.followUpAt, quoteExpiresAt: l.quoteExpiresAt, quoteSentAt: l.quoteSentAt, lastCustomerMessageAt: l.conversation.lastCustomerMessageAt, waiting, withZeen: l.conversation.status === "AI", travelDates: l.travelDates }, timeZone, now),
      updatedAt: l.updatedAt.toISOString(),
    };
  });
}

/** The chats for the inbox list: newest activity first, only chats that have at least one message. */
export async function listInboxChats(agencyId: string) {
  const chats = await db.waConversation.findMany({
    where: { agencyId, messages: { some: {} } },
    orderBy: { updatedAt: "desc" },
    take: 100,
    include: { contact: { select: { id: true, name: true, phone: true } }, messages: lastHumanReply, handoffs: { where: { resolvedAt: null }, orderBy: { startedAt: "desc" }, take: 1, select: { reason: true } }, leads: { orderBy: { createdAt: "desc" }, take: 1, select: { status: true, stage: true, packagePreference: true, destination: true } } },
  });
  const latest = await db.waMessage.findMany({
    where: { agencyId, conversationId: { in: chats.map((c) => c.id) } },
    orderBy: [{ conversationId: "asc" }, { createdAt: "desc" }],
    distinct: ["conversationId"],
    select: { conversationId: true, body: true, createdAt: true, type: true },
  });
  const last = new Map(latest.map((m) => [m.conversationId, m]));
  return chats
    .map((c) => ({ ...c, last: last.get(c.id) ?? null, waiting: isWaitingOnPerson({ status: c.status, lastCustomerMessageAt: c.lastCustomerMessageAt, lastHumanReplyAt: c.messages[0]?.createdAt ?? null }) }))
    .sort((a, b) => (b.last?.createdAt.getTime() ?? 0) - (a.last?.createdAt.getTime() ?? 0));
}

export async function getThread(agencyId: string, conversationId: string) {
  const thread = await db.waConversation.findFirst({
    where: { id: conversationId, agencyId },
    include: { contact: true, messages: { orderBy: { createdAt: "asc" } }, notes: { orderBy: { createdAt: "asc" } }, leads: { orderBy: { createdAt: "desc" }, take: 1 }, handoffs: { orderBy: { startedAt: "desc" }, take: 1 } },
  });
  if (!thread) return null;
  // Past trips: this customer's earlier leads that ended in a booking.
  const past = await db.waLead.findMany({ where: { agencyId, contactId: thread.contactId, stage: "BOOKED", NOT: { conversationId: thread.id } }, orderBy: { updatedAt: "desc" }, take: 3, select: { destination: true, packagePreference: true, updatedAt: true } });
  return { ...thread, pastTrips: past.map((p) => `${p.destination ?? p.packagePreference ?? "Trip"} · ${p.updatedAt.getUTCFullYear()}`) };
}
