/* The Analytics numbers, worked out from recorded rows only. Pure; the loading is in analytics-data.ts.

   Two ways of counting, on purpose:
   - the headline figures count what happened inside the period (quotes sent, bookings made);
   - the funnel and the conversion rate follow the people who first got in touch inside the period, so a later step can
     never be bigger than an earlier one. */

import { dayKey, STAGES, type Stage } from "./leads";

const DAY = 86_400_000;

export const RANGES = [7, 30, 90] as const;
export type Range = (typeof RANGES)[number];
export const asRange = (v: unknown): Range => (RANGES.find((r) => String(r) === String(v)) ?? 30);

export type ARow = {
  conversations: { id: string; createdAt: Date }[];
  messages: { conversationId: string; sender: "CUSTOMER" | "AI" | "HUMAN" | "SYSTEM"; createdAt: Date }[];
  leads: { id: string; conversationId: string; stage: Stage; value: number | null; ownerId: string | null; tripType: string | null; quoteSentAt: Date | null; events: { type: string; detail: string | null; createdAt: Date }[] }[];
  handoffs: { conversationId: string; startedAt: Date; manual: boolean }[];
  /** Who a chat belongs to, for crediting the reply after a hand-off. */
  assignees: Record<string, string | null>;
};

/** The furthest step a lead ever reached, so one that was later marked lost still counts for the steps it got through. */
export function furthestStage(lead: ARow["leads"][number]): number {
  const rank = (s: string | null | undefined) => (s && s !== "LOST" ? STAGES.indexOf(s as Stage) : -1);
  return Math.max(0, rank(lead.stage), lead.quoteSentAt ? STAGES.indexOf("QUOTE_SENT") : 0, ...lead.events.map((e) => (e.type === "stage_changed" ? rank(e.detail) : e.type === "quote_sent" ? STAGES.indexOf("QUOTE_SENT") : 0)));
}

export const median = (list: number[]): number | null => {
  if (list.length === 0) return null;
  const s = [...list].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid]! : (s[mid - 1]! + s[mid]!) / 2;
};

/** "▲ 18% vs prev", "▼ 4%", or null when there is nothing earlier to compare with. */
export function change(now: number, before: number): { up: boolean; percent: number } | null {
  if (before === 0) return null;
  const percent = Math.round(((now - before) / before) * 100);
  return { up: percent >= 0, percent: Math.abs(percent) };
}

function period(rows: ARow, from: Date, to: Date) {
  const inside = (d: Date) => d >= from && d < to;
  const wrote = new Set(rows.messages.filter((m) => m.sender === "CUSTOMER").map((m) => m.conversationId));
  const enquiries = rows.conversations.filter((c) => inside(c.createdAt) && wrote.has(c.id));
  const cohort = new Set(enquiries.map((c) => c.id));
  const reached = new Map<string, number>();
  for (const l of rows.leads) if (cohort.has(l.conversationId)) reached.set(l.conversationId, Math.max(reached.get(l.conversationId) ?? 0, furthestStage(l)));
  const funnel = (["QUALIFIED", "QUOTE_SENT", "DEPOSIT_PAID", "BOOKED"] as const).map((s) => [...reached.values()].filter((r) => r >= STAGES.indexOf(s)).length);

  const quoted = rows.leads.filter((l) => l.events.some((e) => inside(e.createdAt) && (e.type === "quote_sent" || (e.type === "stage_changed" && e.detail === "QUOTE_SENT"))));
  // A booking counts while the lead is still Booked, in the period it was moved there.
  const booked = rows.leads.filter((l) => l.stage === "BOOKED" && l.events.some((e) => e.type === "stage_changed" && e.detail === "BOOKED" && inside(e.createdAt)));

  return {
    enquiries,
    cohortLeads: rows.leads.filter((l) => cohort.has(l.conversationId)),
    funnel: [enquiries.length, ...funnel],
    quotes: quoted.length,
    booked,
    bookedValue: booked.reduce((a, l) => a + (l.value ?? 0), 0),
    conversion: enquiries.length ? (funnel[3]! / enquiries.length) * 100 : null,
  };
}

export function computeAnalytics(rows: ARow, options: { range: Range; now: Date; timeZone: string; outsideHours: ((d: Date) => boolean) | null }) {
  const { range, now, timeZone } = options;
  const from = new Date(now.getTime() - range * DAY);
  const current = period(rows, from, new Date(now.getTime() + 1));
  const previous = period(rows, new Date(from.getTime() - range * DAY), from);

  const hourly = Array.from({ length: 24 }, () => 0);
  const hourOf = new Intl.DateTimeFormat("en-GB", { timeZone, hour: "2-digit", hourCycle: "h23" });
  for (const m of rows.messages) if (m.sender === "CUSTOMER" && m.createdAt >= from) hourly[Number(hourOf.format(m.createdAt)) % 24]! += 1;

  const byChat = new Map<string, ARow["messages"]>();
  for (const m of [...rows.messages].sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime())) byChat.set(m.conversationId, [...(byChat.get(m.conversationId) ?? []), m]);

  let away: { share: number; answered: number; total: number; medianSeconds: number | null } | null = null;
  if (options.outsideHours) {
    const waits: number[] = [];
    let total = 0;
    for (const c of current.enquiries) {
      const messages = byChat.get(c.id) ?? [];
      const first = messages.find((m) => m.sender === "CUSTOMER");
      if (!first || !options.outsideHours(first.createdAt)) continue;
      total++;
      const reply = messages.find((m) => m.sender === "AI" && m.createdAt >= first.createdAt);
      if (reply) waits.push((reply.createdAt.getTime() - first.createdAt.getTime()) / 1000);
    }
    away = { share: current.enquiries.length ? Math.round((total / current.enquiries.length) * 100) : 0, total, answered: waits.length, medianSeconds: median(waits) };
  }

  // After a hand-off: the minutes until a person's first message, credited to whoever has the chat.
  const replyMinutes = new Map<string, number[]>();
  for (const h of rows.handoffs) {
    if (h.manual || h.startedAt < from) continue;
    const who = rows.assignees[h.conversationId];
    const reply = (byChat.get(h.conversationId) ?? []).find((m) => m.sender === "HUMAN" && m.createdAt >= h.startedAt);
    if (who && reply) replyMinutes.set(who, [...(replyMinutes.get(who) ?? []), (reply.createdAt.getTime() - h.startedAt.getTime()) / 60_000]);
  }
  const team = (userId: string) => {
    const mine = current.booked.filter((l) => l.ownerId === userId);
    return { booked: mine.length, value: mine.reduce((a, l) => a + (l.value ?? 0), 0), replyMinutes: median(replyMinutes.get(userId) ?? []) };
  };

  return {
    from,
    kpis: {
      enquiries: { value: current.enquiries.length, change: change(current.enquiries.length, previous.enquiries.length) },
      quotes: { value: current.quotes, change: change(current.quotes, previous.quotes) },
      bookings: { value: current.booked.length, change: change(current.booked.length, previous.booked.length) },
      conversion: { value: current.conversion, points: current.conversion !== null && previous.conversion !== null ? Math.round((current.conversion - previous.conversion) * 10) / 10 : null },
      bookedValue: current.bookedValue,
    },
    funnel: current.funnel,
    cohortLeads: current.cohortLeads,
    hourly,
    away,
    team,
    today: dayKey(now, timeZone),
  };
}

export const TYPE_COLORS = ["#5CC8FF", "#C7B0FF", "#FFD27A", "#9BDDFF", "#FF9BB0", "#3DDC97"] as const;
export const OTHER_COLOR = "#7D8392";

/** The six most common trip types and "Other" for the rest, as whole percentages that add up to 100. */
export function typeShares(types: (string | null)[]): { name: string; percent: number; color: string }[] {
  const counts = new Map<string, number>();
  for (const t of types) {
    const name = t?.trim() || "Not known yet";
    counts.set(name, (counts.get(name) ?? 0) + 1);
  }
  const sorted = [...counts].sort((a, b) => (a[0] === "Not known yet" ? 1 : b[0] === "Not known yet" ? -1 : b[1] - a[1] || a[0].localeCompare(b[0])));
  const top = sorted.slice(0, 6);
  const rest = sorted.slice(6).reduce((a, [, n]) => a + n, 0);
  const list = [...top.map(([name, n], i) => ({ name, n, color: name === "Not known yet" ? OTHER_COLOR : TYPE_COLORS[i]! })), ...(rest ? [{ name: "Other", n: rest, color: OTHER_COLOR }] : [])];
  const total = list.reduce((a, x) => a + x.n, 0);
  if (!total) return [];
  // Largest remainder, so rounding never shows 99% or 101%.
  const exact = list.map((x) => ({ ...x, floor: Math.floor((x.n / total) * 100), part: ((x.n / total) * 100) % 1 }));
  const spare = 100 - exact.reduce((a, x) => a + x.floor, 0);
  const bumped = new Set([...exact].sort((a, b) => b.part - a.part).slice(0, spare).map((x) => x.name));
  return exact.map((x) => ({ name: x.name, color: x.color, percent: x.floor + (bumped.has(x.name) ? 1 : 0) }));
}
