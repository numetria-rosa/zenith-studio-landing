import { db } from "@/lib/db";
import { isWithinBusinessHours } from "@/lib/whatsapp-umrah/hours";
import { agencyTimezone, customerName, listInboxChats, listLeadCards, type LeadCard } from "./crm";
import { formatMoney, type Currency } from "./kb/money";
import { agencyCurrency, countDocs, listOpenUnanswered } from "./kb/store";
import { OPEN_STAGES, clockTime, dayKey, sumValue } from "./leads";
import { awayWindow, busiestHour, needsYouQueue, topNames } from "./overview";

const DAY = 86_400_000;

/** "Bali · 2 travellers · 14 Jun" */
export function leadLine(l: Pick<LeadCard, "destination" | "travelers" | "travelDates">): string {
  return [l.destination, l.travelers ? `${l.travelers} traveller${l.travelers === 1 ? "" : "s"}` : null, l.travelDates].filter(Boolean).join(" · ");
}

export async function loadOverview(agencyId: string, base: string, now = new Date()) {
  const [timeZone, currency] = await Promise.all([agencyTimezone(agencyId), agencyCurrency(agencyId) as Promise<Currency>]);
  const { from, to } = awayWindow(now, timeZone);
  const since30 = new Date(now.getTime() - 30 * DAY);
  const since7 = new Date(now.getTime() - 7 * DAY);

  const [cards, chats, questions, away, awayHandoffs, newChats, events, newLeads, hours, tests, counts, liveDocs] = await Promise.all([
    listLeadCards(agencyId, now),
    listInboxChats(agencyId),
    listOpenUnanswered(agencyId),
    db.waMessage.findMany({ where: { agencyId, direction: "IN", createdAt: { gte: from, lt: to } }, select: { conversationId: true, createdAt: true } }),
    db.waHandoff.findMany({ where: { agencyId, startedAt: { gte: from, lt: to } }, distinct: ["conversationId"], select: { conversationId: true } }),
    db.waConversation.findMany({ where: { agencyId, createdAt: { gte: since30 }, messages: { some: { direction: "IN" } } }, select: { createdAt: true } }),
    db.waLeadEvent.findMany({ where: { createdAt: { gte: since30 }, type: { in: ["quote_sent", "stage_changed"] }, lead: { agencyId } }, select: { leadId: true, type: true, detail: true, createdAt: true, lead: { select: { value: true, stage: true } } } }),
    db.waLead.findMany({ where: { agencyId, createdAt: { gte: since30 } }, select: { id: true, createdAt: true, value: true } }),
    db.waAgentSettings.findUnique({ where: { agencyId }, select: { businessHours: true, awayMode: true, tone: true, languagesEnabled: true } }),
    db.waPromptRun.count({ where: { agencyId, conversationId: null, stage: { in: ["DRAFT", "ESCALATION"] } } }),
    countDocs(agencyId),
    db.waKbDocument.count({ where: { agencyId, status: "LIVE", kind: { in: ["TRIP", "GROUP_PACKAGE", "FAQ", "INFO"] } } }),
  ]);

  const byId = new Map(cards.map((c) => [c.conversationId, c]));
  const money = (n: number) => formatMoney(n, currency);
  const waiting = chats.filter((c) => c.waiting);
  const queue = needsYouQueue(base, {
    leads: cards.map((c) => ({ conversationId: c.conversationId, name: c.name, hot: c.hot, stage: c.stage, summary: leadLine(c), value: c.value !== null ? money(c.value) : c.budget !== null ? `Budget about ${money(c.budget)}` : null, flagKind: c.flag?.kind ?? null, waiting: c.flag?.kind === "needs_you" })),
    waiting: waiting.map((c) => ({ conversationId: c.id, name: customerName(c.contact), summary: byId.get(c.id) ? leadLine(byId.get(c.id)!) : "", since: c.lastCustomerMessageAt ? `Waiting since ${clockTime(c.lastCustomerMessageAt, timeZone)}` : "Waiting for a reply" })),
    questions: questions.map((q) => ({ id: q.id, question: q.question, count: q.count })),
  });

  const awayChats = new Set(away.map((m) => m.conversationId));
  const handed = awayHandoffs.filter((h) => awayChats.has(h.conversationId)).length;

  const today = dayKey(now, timeZone);
  const yesterday = dayKey(new Date(now.getTime() - DAY), timeZone);
  const enquiriesOn = (day: string) => newChats.filter((c) => dayKey(c.createdAt, timeZone) === day).length;
  const quotes = events.filter((e) => e.type === "quote_sent");
  const booked = (since: Date) => {
    const ids = new Map(events.filter((e) => e.type === "stage_changed" && e.detail === "BOOKED" && e.createdAt >= since && e.lead.stage === "BOOKED").map((e) => [e.leadId, e.lead.value ?? 0]));
    return { count: ids.size, value: [...ids.values()].reduce((a, b) => a + b, 0) };
  };
  const open = cards.filter((c) => OPEN_STAGES.includes(c.stage));
  const month = booked(since30);

  return {
    currency,
    queue,
    away: {
      chats: awayChats.size,
      answered: awayChats.size - handed,
      handed,
      busiest: busiestHour(away.map((m) => m.createdAt), timeZone),
      places: topNames(cards.filter((c) => awayChats.has(c.conversationId)).map((c) => c.destination), 3).map((p) => p.name),
    },
    kpis: {
      enquiriesToday: enquiriesOn(today),
      enquiriesDelta: enquiriesOn(today) - enquiriesOn(yesterday),
      quotesToday: quotes.filter((e) => dayKey(e.createdAt, timeZone) === today).length,
      quotesWeek: quotes.filter((e) => e.createdAt >= since7).length,
      bookingsWeek: booked(since7).count,
      pipelineValue: sumValue(open),
      pipelineCount: open.length,
    },
    /** The last 30 days, from recorded data only. */
    report: {
      enquiries: newChats.length,
      outsideHours: hours?.businessHours ? newChats.filter((c) => !isWithinBusinessHours(hours.businessHours, timeZone, c.createdAt)).length : null,
      newLeads: newLeads.length,
      newLeadsValue: sumValue(newLeads),
      quotes: new Set(quotes.map((e) => e.leadId)).size,
      bookings: month.count,
      bookedValue: month.value,
    },
    destinations: topNames(cards.filter((c) => new Date(c.updatedAt) >= since7).map((c) => c.destination)),
    setup: { liveDocs, counts, tested: tests > 0, tone: hours?.tone ?? null, languages: hours?.languagesEnabled.length ?? 0, open247: hours?.awayMode !== "AWAY_MESSAGE_ONLY", hasSettings: !!hours },
  };
}
