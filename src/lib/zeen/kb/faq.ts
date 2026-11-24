/* A Zeen travel FAQ or policy: one question, the answer Zeen gives word for word, other ways customers ask it, and where it applies. */

import { clean, cleanBool, cleanList, cleanLong, cleanOne, isRecord } from "./clean";

export const FAQ_CATEGORIES = ["Booking & payments", "Cancellations & changes", "Travel documents", "Flights & baggage", "Protection & policies", "Other"] as const;
export const FAQ_SCOPES = ["all", "only"] as const;
export const ANSWER_MAX = 600;

export type FaqFields = {
  question: string;
  answer: string;
  /** Other ways customers phrase it. */
  alts: string[];
  category: string;
  /** "all": every trip and package; "only": just the ones in `only` (ids of trips and packages). */
  scope: (typeof FAQ_SCOPES)[number];
  only: string[];
  /** Zeen answers, then passes the chat to the team. */
  handoffAfter: boolean;
};

export const emptyFaq = (): FaqFields => ({ question: "", answer: "", alts: [], category: "Booking & payments", scope: "all", only: [], handoffAfter: false });

export function cleanFaq(input: unknown): FaqFields {
  const d = emptyFaq();
  const r = isRecord(input) ? input : {};
  return {
    question: clean(r.question, 200),
    answer: cleanLong(r.answer, ANSWER_MAX),
    alts: cleanList(r.alts, 12, 160),
    category: clean(r.category, 60) || d.category,
    scope: cleanOne(r.scope, FAQ_SCOPES, "all"),
    only: cleanList(r.only, 40, 60),
    handoffAfter: cleanBool(r.handoffAfter),
  };
}

/** The labelled block the agent reads. `scopeNames` are the trips and packages an "only these" FAQ is limited to. */
export function faqToText(f: FaqFields, scopeNames: string[] = []): string {
  const lines = [`FAQ: ${f.question}`, `Answer (give this word for word): ${f.answer}`];
  if (f.alts.length) lines.push(`Customers also ask: ${f.alts.join("; ")}`);
  lines.push(`Category: ${f.category}`);
  if (f.scope === "only" && scopeNames.length) lines.push(`Only applies to: ${scopeNames.join(", ")}`);
  if (f.handoffAfter) lines.push("After answering, hand the chat to the team.");
  return lines.join("\n");
}

const STOP = new Set(["the", "a", "an", "do", "does", "i", "you", "we", "can", "is", "are", "to", "for", "of", "my", "your", "our", "how", "what", "it", "in", "on", "and", "or", "with", "be", "will", "if", "so"]);
const words = (s: string) => new Set(s.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, " ").split(/\s+/).filter((w) => w.length > 1 && !STOP.has(w)));

/** The existing FAQ whose question shares the most meaning-bearing words with this one (at least half of the shorter question's), or null. */
export function similarFaq<T extends { id: string; question: string }>(question: string, others: T[]): T | null {
  const a = words(question);
  if (a.size === 0) return null;
  let best: { item: T; score: number } | null = null;
  for (const o of others) {
    const b = words(o.question);
    if (b.size === 0) continue;
    let shared = 0;
    for (const w of a) if (b.has(w)) shared++;
    const score = shared / Math.min(a.size, b.size);
    if (shared >= 1 && score >= 0.5 && (!best || score > best.score)) best = { item: o, score };
  }
  return best?.item ?? null;
}
