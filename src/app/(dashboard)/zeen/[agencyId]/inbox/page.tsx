import { notFound } from "next/navigation";
import { PageHeader } from "@/components/zeen";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { handoffCategory } from "@/lib/whatsapp-umrah/agent/handoff-category";
import { guessLanguage } from "@/lib/whatsapp-umrah/agent/language";
import { LANGUAGE_NAMES } from "@/lib/whatsapp-umrah/agent/persona";
import { LANGUAGES } from "@/lib/whatsapp-umrah/agent/types";
import { requireTravelPage } from "@/lib/zeen/access";
import { agencyTimezone, colorFor, customerName, getThread, leadPlace, listInboxChats, liveTrips, teamMembers } from "@/lib/zeen/crm";
import { briefRows } from "@/lib/zeen/agent-travel";
import { cleanBrief } from "@/lib/zeen/custom-trip";
import { replyWindow, startingTab, inInboxTab } from "@/lib/zeen/inbox";
import { formatMoney } from "@/lib/zeen/kb/money";
import { cleanPackage } from "@/lib/zeen/kb/package";
import { agencyCurrency, listDocs } from "@/lib/zeen/kb/store";
import { cleanTrip } from "@/lib/zeen/kb/trip";
import { STAGE_META, clockTime, dayKey, dayMonth } from "@/lib/zeen/leads";
import { InboxView, type ChatItem, type Entry, type Thread } from "./InboxView";
import type { QuoteOption } from "./Dialogs";
import { getT } from "@/lib/whatsapp-umrah/ui-lang-server";

export const metadata = { title: "Inbox" };

export default async function InboxPage({ params, searchParams }: { params: Promise<{ agencyId: string }>; searchParams: Promise<{ c?: string; quote?: string }> }) {
  const t = await getT();
  const session = await auth();
  if (!session?.user?.id) notFound();
  const meId = session.user.id;
  const { agencyId } = await params;
  const query = await searchParams;
  const { agency } = await requireTravelPage(agencyId);

  const [chats, team, timeZone, currency, trips, tripDocs, packageDocs, me] = await Promise.all([
    listInboxChats(agencyId),
    teamMembers(agencyId),
    agencyTimezone(agencyId),
    agencyCurrency(agencyId),
    liveTrips(agencyId),
    listDocs(agencyId, "TRIP"),
    listDocs(agencyId, "GROUP_PACKAGE"),
    db.waMembership.findFirst({ where: { agencyId, userId: meId }, select: { role: true } }),
  ]);

  const now = new Date();
  const today = dayKey(now, timeZone);
  const when = (d: Date) => (dayKey(d, timeZone) === today ? clockTime(d, timeZone) : now.getTime() - d.getTime() < 6 * 86_400_000 ? d.toLocaleDateString("en-GB", { weekday: "short", timeZone }) : dayMonth(d, timeZone));
  const stamp = (d: Date) => (dayKey(d, timeZone) === today ? clockTime(d, timeZone) : `${dayMonth(d, timeZone)}, ${clockTime(d, timeZone)}`);

  const list: ChatItem[] = chats.map((c) => {
    const lead = c.leads[0];
    const name = customerName(c.contact);
    const preview = c.last?.body ?? (c.last ? "Sent a photo, file or voice note" : "");
    // The only stage the design shows on a chat is a sent quote.
    const stage = lead?.stage === "QUOTE_SENT" ? STAGE_META.QUOTE_SENT : null;
    return {
      id: c.id,
      name,
      color: colorFor(c.contact.id),
      preview,
      time: c.last ? when(c.last.createdAt) : "",
      status: c.status,
      waiting: c.waiting,
      assigneeId: c.status === "HUMAN" ? c.assigneeId : null,
      hot: lead?.status === "HOT" && (lead.stage === "NEW" || lead.stage === "QUALIFIED"),
      category: c.status === "HUMAN" && c.handoffs[0] ? handoffCategory(c.handoffs[0].reason) : null,
      stageLabel: stage?.label ?? null,
      stageColor: stage?.color ?? null,
      search: [name, c.contact.phone, preview, lead?.packagePreference, lead?.destination].filter(Boolean).join(" ").toLowerCase(),
    };
  });

  // The chat asked for, else the first one in the tab that opens.
  const firstTab = startingTab(list, meId, null);
  const activeId = query.c ?? list.find((c) => inInboxTab(c, firstTab, meId))?.id ?? list[0]?.id ?? null;
  const raw = activeId ? await getThread(agencyId, activeId) : null;

  let thread: Thread | null = null;
  if (raw) {
    const lead = raw.leads[0] ?? null;
    const brief = cleanBrief(lead?.brief);
    const name = customerName(raw.contact);
    const place = lead ? leadPlace(lead, trips) : { destination: null, tripType: null, trip: null };
    const customerWords = raw.messages.filter((m) => m.sender === "CUSTOMER" && m.body);
    const entries = [
      ...raw.messages.map((m) => ({ at: m.createdAt, entry: { kind: "msg", id: m.id, who: m.sender === "CUSTOMER" ? "customer" : m.sender === "HUMAN" ? "team" : "ai", body: m.body ?? "Sent a photo, file or voice note", time: stamp(m.createdAt), template: m.type === "TEMPLATE" } as Entry })),
      ...raw.notes.map((n) => ({ at: n.createdAt, entry: { kind: "note", id: n.id, author: n.authorName, body: n.body, time: stamp(n.createdAt) } as Entry })),
    ].sort((a, b) => a.at.getTime() - b.at.getTime());
    thread = {
      id: raw.id,
      contactId: raw.contactId,
      name,
      firstName: raw.contact.name?.trim().split(/\s+/)[0] ?? "there",
      color: colorFor(raw.contactId),
      status: raw.status,
      assigneeId: raw.assigneeId,
      hot: lead?.status === "HOT" && (lead.stage === "NEW" || lead.stage === "QUALIFIED"),
      category: raw.status === "HUMAN" && raw.handoffs[0] ? handoffCategory(raw.handoffs[0].reason) : null,
      source: raw.entryPoint === "CTWA_AD" ? "via a Click-to-WhatsApp ad" : raw.entryPoint === "FB_CTA" ? "via a Facebook button" : `+${raw.contact.phone.replace(/^\+/, "")}`,
      summary: [
        ["Destination", place.destination],
        ["Dates", lead?.travelDates ?? null],
        ["Travellers", lead?.travelers ? String(lead.travelers) : null],
        ["Budget", lead?.budgetGbp ? `~${formatMoney(lead.budgetGbp, currency)}` : null],
        ["From", lead?.departureCity ?? null],
        ["Trip", place.trip],
        ["Wants", lead?.hotelTier ?? lead?.notes ?? null],
        ["Value", lead?.value != null ? formatMoney(lead.value, currency) : null],
      ],
      entries: entries.map((e) => e.entry),
      window: replyWindow(raw.lastCustomerMessageAt, now),
      brief: brief ? { done: brief.done, lines: await briefRows(agencyId, brief) } : null,
      lead: lead ? { id: lead.id, stage: lead.stage, value: lead.value, ownerId: lead.ownerId, followUpAt: lead.followUpAt?.toISOString() ?? null, followUpLabel: lead.followUpAt ? stamp(lead.followUpAt) : null } : null,
      pastTrips: raw.pastTrips,
      language: customerWords.length ? LANGUAGE_NAMES[guessLanguage(customerWords[customerWords.length - 1]!.body!, LANGUAGES)] : "Not known yet",
      marketing: !!raw.contact.marketingOptInAt,
      optedOut: raw.contact.optOut,
      quoteTitle: place.trip,
      travelDates: lead?.travelDates ?? null,
      party: { adults: Math.min(lead?.travelers ?? 2, 30), children: 0, infants: 0 },
      exportHref: `/api/whatsapp-umrah/${agencyId}/contacts/${raw.contactId}/export`,
    };
  }

  const tripById = new Map(tripDocs.map((d) => [d.id, cleanTrip(d.fields)]));
  const quoteOptions: QuoteOption[] = [
    ...packageDocs.filter((d) => d.status === "LIVE").map((d): QuoteOption => {
      const fields = cleanPackage(d.fields);
      const trip = fields.tripRef ? tripById.get(fields.tripRef) : undefined;
      return { id: d.id, title: d.title, kind: "package", fields, nights: trip?.nights ?? null, destination: trip?.destination.split(",")[0]?.trim() ?? null };
    }),
    // The cover picture is only for the dashboard cards, so it isn't sent to the browser here.
    ...tripDocs.filter((d) => d.status === "LIVE").map((d): QuoteOption => ({ id: d.id, title: d.title, kind: "trip", fields: { ...cleanTrip(d.fields), cover: null } })),
  ];

  return (
    <div>
      <PageHeader title={t("Inbox")} subtitle={t("Every WhatsApp conversation, shared with your team. Zeen answers, you step in when it matters.")} />
      <InboxView agencyId={agencyId} agencyName={agency.name} meId={meId} isOwner={me?.role === "OWNER"} chats={list} thread={thread} team={team} currency={currency} quoteOptions={quoteOptions} paymentUrl={agency.agentSettings?.paymentLinkUrl ?? ""} openQuote={query.quote === "1" && !!thread} />
    </div>
  );
}
