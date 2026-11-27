/* The Overview page's numbers and its "Needs you" queue. Everything is counted from what is recorded; nothing is estimated. */

import { dayKey } from "./leads";

/* ---------- the needs-you queue ---------- */

export type QueueKind = "hot" | "person" | "expiring" | "unanswered" | "quiet";

export type QueueLead = {
  conversationId: string;
  name: string;
  hot: boolean;
  stage: string;
  summary: string;
  value: string | null;
  flagKind: string | null;
  waiting: boolean;
};
export type QueueChat = { conversationId: string; name: string; summary: string; since: string };
export type QueueQuestion = { id: string; question: string; count: number };

export type QueueItem = { key: string; kind: QueueKind; title: string; detail: string; action: string; href: string };

export const QUEUE_META: Record<QueueKind, { label: string; color: string; icon: "flame" | "userCheck" | "quote" | "help" | "clock"; action: string }> = {
  hot: { label: "Hot lead", color: "#FF9BB0", icon: "flame", action: "Send quote" },
  person: { label: "Wants a person", color: "#FFD27A", icon: "userCheck", action: "Reply" },
  expiring: { label: "Quote expires today", color: "#5CC8FF", icon: "quote", action: "Follow up" },
  unanswered: { label: "Zeen couldn't answer", color: "#C7B0FF", icon: "help", action: "Add answer" },
  quiet: { label: "Gone quiet", color: "#A9AEBA", icon: "clock", action: "Nudge" },
};

/** One line per thing that needs a person, most urgent kind first. A chat appears once, under its most urgent reason. */
export function needsYouQueue(base: string, input: { leads: QueueLead[]; waiting: QueueChat[]; questions: QueueQuestion[] }): QueueItem[] {
  const seen = new Set<string>();
  const items: QueueItem[] = [];
  const chat = (kind: QueueKind, conversationId: string, title: string, detail: string, quote = false) => {
    if (seen.has(conversationId)) return;
    seen.add(conversationId);
    items.push({ key: `${kind}-${conversationId}`, kind, title, detail, action: QUEUE_META[kind].action, href: `${base}/inbox?c=${conversationId}${quote ? "&quote=1" : ""}` });
  };
  const join = (...bits: (string | null)[]) => bits.filter(Boolean).join(" · ");
  for (const l of input.leads) if (l.hot && (l.stage === "NEW" || l.stage === "QUALIFIED")) chat("hot", l.conversationId, join(l.name, l.summary), l.value ?? "Ready for a quote", true);
  for (const w of input.waiting) chat("person", w.conversationId, join(w.name, w.summary), w.since);
  for (const l of input.leads) if (l.flagKind === "expires") chat("expiring", l.conversationId, join(l.name, l.summary), join(l.value, "not accepted yet"));
  const questions = input.questions.slice(0, 2).map<QueueItem>((q) => ({ key: `unanswered-${q.id}`, kind: "unanswered", title: `“${q.question}”`, detail: `Asked ${q.count} time${q.count === 1 ? "" : "s"}`, action: QUEUE_META.unanswered.action, href: `${base}/kb?tab=unanswered` }));
  items.push(...questions);
  for (const l of input.leads) if (l.flagKind === "quiet") chat("quiet", l.conversationId, join(l.name, l.summary), join("No reply since the quote", l.value));
  return items;
}

/* ---------- "while you were away" ---------- */

/** The moment a wall-clock hour on a given local day happens, in a timezone. */
export function zonedHour(day: string, hour: number, timeZone: string): Date {
  const guess = new Date(`${day}T${String(hour).padStart(2, "0")}:00:00Z`);
  const parts = new Intl.DateTimeFormat("en-GB", { timeZone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false }).formatToParts(guess);
  const get = (k: string) => Number(parts.find((p) => p.type === k)?.value);
  const shown = Date.UTC(get("year"), get("month") - 1, get("day"), get("hour") % 24, get("minute"));
  return new Date(guess.getTime() - (shown - guess.getTime()));
}

export const AWAY_FROM = 18;
export const AWAY_TO = 9;

/** The last evening-to-morning stretch: 18:00 yesterday to 09:00 today. Before 9 in the morning it runs up to now; in the evening, from today's 18:00. */
export function awayWindow(now: Date, timeZone: string): { from: Date; to: Date } {
  const today = dayKey(now, timeZone);
  const yesterday = dayKey(new Date(now.getTime() - 86_400_000), timeZone);
  const evening = zonedHour(today, AWAY_FROM, timeZone);
  if (now >= evening) return { from: evening, to: now };
  const morning = zonedHour(today, AWAY_TO, timeZone);
  return { from: zonedHour(yesterday, AWAY_FROM, timeZone), to: now < morning ? now : morning };
}

/** The local hour most messages arrived in, or null with none. */
export function busiestHour(times: Date[], timeZone: string): number | null {
  const by = new Map<number, number>();
  for (const t of times) {
    const h = Number(new Intl.DateTimeFormat("en-GB", { timeZone, hour: "2-digit", hour12: false }).format(t)) % 24;
    by.set(h, (by.get(h) ?? 0) + 1);
  }
  return [...by].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0]?.[0] ?? null;
}

/** The most common names, with each bar's width against the biggest. */
export function topNames(names: (string | null)[], limit = 6): { name: string; count: number; pct: number }[] {
  const by = new Map<string, number>();
  for (const n of names) if (n?.trim()) by.set(n.trim(), (by.get(n.trim()) ?? 0) + 1);
  const list = [...by].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, limit);
  const max = list[0]?.[1] ?? 1;
  return list.map(([name, count]) => ({ name, count, pct: Math.round((count / max) * 100) }));
}
