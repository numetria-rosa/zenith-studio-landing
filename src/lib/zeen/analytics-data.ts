/* Loads the rows Analytics is worked out from. Every query is for one agency. */

import { db } from "@/lib/db";
import { isWithinBusinessHours } from "@/lib/whatsapp-umrah/hours";
import { computeAnalytics, typeShares, type Range } from "./analytics";
import { agencyTimezone, leadPlace, liveTrips, teamMembers } from "./crm";
import { agencyCurrency, listOpenUnanswered } from "./kb/store";
import type { Currency } from "./kb/money";

export async function loadAnalytics(agencyId: string, range: Range, now = new Date()) {
  const [timeZone, currency, settings, trips, team, unanswered] = await Promise.all([
    agencyTimezone(agencyId),
    agencyCurrency(agencyId) as Promise<Currency>,
    db.waAgentSettings.findUnique({ where: { agencyId }, select: { businessHours: true } }),
    liveTrips(agencyId),
    teamMembers(agencyId),
    listOpenUnanswered(agencyId),
  ]);
  // This period and the one before it, which the changes are measured against.
  const since = new Date(now.getTime() - 2 * range * 86_400_000);
  const [conversations, messages, leads, handoffs] = await Promise.all([
    db.waConversation.findMany({ where: { agencyId, createdAt: { gte: since } }, select: { id: true, createdAt: true } }),
    db.waMessage.findMany({ where: { agencyId, createdAt: { gte: since } }, select: { conversationId: true, sender: true, createdAt: true } }),
    db.waLead.findMany({
      where: { agencyId, OR: [{ createdAt: { gte: since } }, { updatedAt: { gte: since } }, { events: { some: { createdAt: { gte: since } } } }, { conversation: { createdAt: { gte: since } } }] },
      select: { id: true, conversationId: true, stage: true, value: true, ownerId: true, tripType: true, destination: true, packagePreference: true, quoteSentAt: true, conversation: { select: { assigneeId: true } }, events: { select: { type: true, detail: true, createdAt: true } } },
    }),
    db.waHandoff.findMany({ where: { agencyId, startedAt: { gte: since } }, select: { conversationId: true, startedAt: true, triggeredBy: true } }),
  ]);
  const assigned = await db.waConversation.findMany({ where: { agencyId, id: { in: handoffs.map((h) => h.conversationId) } }, select: { id: true, assigneeId: true, leads: { orderBy: { createdAt: "desc" }, take: 1, select: { ownerId: true } } } });

  const result = computeAnalytics(
    {
      conversations,
      messages,
      leads: leads.map((l) => ({ ...l, tripType: leadPlace(l, trips).tripType })),
      handoffs: handoffs.map((h) => ({ conversationId: h.conversationId, startedAt: h.startedAt, manual: h.triggeredBy === "MANUAL" })),
      assignees: Object.fromEntries(assigned.map((c) => [c.id, c.assigneeId ?? c.leads[0]?.ownerId ?? null])),
    },
    { range, now, timeZone, outsideHours: settings?.businessHours ? (d) => !isWithinBusinessHours(settings.businessHours, timeZone, d) : null },
  );

  return {
    currency,
    ...result,
    types: typeShares(result.cohortLeads.map((l) => l.tripType)),
    teamRows: team.map((m) => ({ userId: m.userId, name: m.name.split(" ")[0]!, initial: m.initial, color: m.color, ...result.team(m.userId) })),
    unanswered: unanswered.slice(0, 3).map((q) => ({ id: q.id, question: q.question, count: q.count })),
    unansweredCount: unanswered.length,
  };
}
