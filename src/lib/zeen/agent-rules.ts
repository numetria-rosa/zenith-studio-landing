/* What a travel agency's agent does beyond the shared pipeline: the owner's hand-off rules (Settings), quoting a matching
   group package first, and noticing a question the knowledge base could not answer. All pure; the loading is in agent-travel.ts. */

import { detectMixedParty, detectParty } from "@/lib/whatsapp-umrah/kb/quote-sentence";
import { HARD_HANDOFF_INTENTS, type Intent, type LeadFields } from "@/lib/whatsapp-umrah/agent/types";
import { isRecord } from "./kb/clean";
import { formatMoney, type Currency } from "./kb/money";
import { whoText, type PackageFields } from "./kb/package";

/** The two rules an owner can change. A customer asking for a person, a complaint and a question Zeen can't answer always
    go to the team, so they are not settings. */
export type HandoffRules = { tripValue: { on: boolean; over: number }; groupSize: { on: boolean; min: number }; fewSeats: { on: boolean } };

export const DEFAULT_RULES: HandoffRules = { tripValue: { on: true, over: 5000 }, groupSize: { on: true, min: 8 }, fewSeats: { on: true } };

const whole = (v: unknown, fallback: number, min: number, max: number) => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) && n >= min && n <= max ? n : fallback;
};

/* The same trip is a bigger number in dirhams, riyals or kronor: 5,000 kronor would send nearly every enquiry to the team. */
const DEFAULT_OVER: Partial<Record<Currency, number>> = { AED: 25_000, SAR: 25_000, SEK: 70_000 };

export function cleanRules(input: unknown, currency: Currency = "GBP"): HandoffRules {
  const r = isRecord(input) ? input : {};
  const value = isRecord(r.tripValue) ? r.tripValue : {};
  const group = isRecord(r.groupSize) ? r.groupSize : {};
  const few = isRecord(r.fewSeats) ? r.fewSeats : {};
  return {
    tripValue: { on: typeof value.on === "boolean" ? value.on : DEFAULT_RULES.tripValue.on, over: whole(value.over, DEFAULT_OVER[currency] ?? DEFAULT_RULES.tripValue.over, 1, 10_000_000) },
    groupSize: { on: typeof group.on === "boolean" ? group.on : DEFAULT_RULES.groupSize.on, min: whole(group.min, DEFAULT_RULES.groupSize.min, 2, 500) },
    fewSeats: { on: typeof few.on === "boolean" ? few.on : DEFAULT_RULES.fewSeats.on },
  };
}

export type Group = { adults: number; children: number; infants: number };

/** "2 personas", "4 Erwachsene": a head count in the other languages. Left alone when children are mentioned, so a
    family is never matched to an adults-only package. */
function otherLanguageParty(message: string): number | null {
  if (/(?<!\p{L})(?:niños?|kinder|kind|barn|bambini|bambino|crianças?|enfants?)(?!\p{L})/iu.test(message)) return null;
  const m = message.match(/(?<!\d)(\d{1,2})\s*(?:personas|adultos|personen|erwachsene|persone|adulti|pessoas|personnes|adultes|personer|vuxna|resenärer)(?!\p{L})/iu);
  const n = m ? Number(m[1]) : 0;
  return n >= 1 && n <= 30 ? n : null;
}

/** Who is travelling, from this message or what the customer said earlier. A bare "for 2" means two adults. */
export function groupFrom(message: string, knownTravellers?: number): Group | null {
  const mixed = detectMixedParty(message);
  if (mixed) return mixed;
  const n = detectParty(message) ?? otherLanguageParty(message) ?? knownTravellers ?? null;
  return n ? { adults: n, children: 0, infants: 0 } : null;
}

export type GroupPackage = Pick<PackageFields, "name" | "adults" | "children" | "infants" | "total"> & { id?: string };

/** A group package quoted by name is a source of the reply, even though it reached the model through the group line. */
export function withNamedPackages<T extends { id: string; kind: string; title: string }>(sources: T[], reply: string, matches: GroupPackage[]): (T | { id: string; kind: string; title: string })[] {
  const said = reply.toLowerCase();
  const named = matches.filter((p) => p.id && p.name && said.includes(p.name.toLowerCase()) && !sources.some((s) => s.id === p.id));
  return [...sources, ...named.map((p) => ({ id: p.id!, kind: "GROUP_PACKAGE", title: p.name }))];
}

/** The packages priced for exactly this group. */
export const packagesFor = <T extends GroupPackage>(group: Group | null, packages: T[]): T[] =>
  group ? packages.filter((p) => p.total !== null && p.adults === group.adults && p.children === group.children && p.infants === group.infants) : [];

/** The prompt line that makes the agent offer a matching group package before pricing a trip person by person. */
export function groupPackageLine(matches: GroupPackage[], currency: Currency): string {
  if (matches.length === 0) return "";
  const list = matches.map((p) => `${p.name}: ${formatMoney(p.total!, currency)} in total for ${whoText(p)}`).join("; ");
  return `GROUP PACKAGES PRICED FOR THIS GROUP (if one fits what they ask about, quote it FIRST, as one price for the whole group, using exactly these figures): ${list}.`;
}

const PER_PERSON = /(?:[£$€]|(?:AED|SAR|SEK|ZAR|TND)\s|(?=\d[\d,]*\s?kr))\s?(\d(?:[\d,]*\d)?)(?:\.\d+)?(?:\s?kr(?:onor)?)?\*?\s*(?:per person|pp\b|each|por persona|pro person|a persona|per persona|a testa|por pessoa|par personne)/gi;

/** What the trip looks like it is worth: the customer's budget, a matching package the reply names, or the travellers times
    the one per-person price the reply gives. Null when there is nothing solid to go on. */
export function tripValue(input: { budget?: number; travellers: number | null; reply: string; matches: GroupPackage[] }): number | null {
  const reply = input.reply.toLowerCase();
  const named = input.matches.filter((p) => reply.includes(p.name.toLowerCase())).map((p) => p.total!);
  const perPerson = [...new Set([...input.reply.matchAll(PER_PERSON)].map((m) => Number(m[1]!.replace(/,/g, ""))))];
  const priced = perPerson.length === 1 && input.travellers ? perPerson[0]! * input.travellers : null;
  const found = [input.budget ?? null, priced, ...named].filter((n): n is number => n !== null && n > 0);
  return found.length ? Math.max(...found) : null;
}

/** Why one of the owner's rules sends this chat to the team, in words the team reads; null when none does. */
export function ruleHit(rules: HandoffRules, facts: { travellers: number | null; value: number | null; fewLeft?: { name: string; seats: number; date: string } | null }, currency: Currency): string | null {
  if (rules.groupSize.on && facts.travellers !== null && facts.travellers >= rules.groupSize.min) return `a group of ${facts.travellers} (your rule: hand over groups of ${rules.groupSize.min} or more)`;
  if (rules.tripValue.on && facts.value !== null && facts.value > rules.tripValue.over) return `a trip worth about ${formatMoney(facts.value, currency)} (your rule: hand over trips over ${formatMoney(rules.tripValue.over, currency)})`;
  if (rules.fewSeats.on && facts.fewLeft) return `${facts.fewLeft.name} has only ${facts.fewLeft.seats} seat${facts.fewLeft.seats === 1 ? "" : "s"} left on ${facts.fewLeft.date} (your rule: tell the team about nearly full departures)`;
  return null;
}

export const travellersIn = (group: Group | null, fields: LeadFields | null | undefined): number | null =>
  fields?.travelers ?? (group ? group.adults + group.children + group.infants : null);

/** True when a hand-off happened because the knowledge base had no answer (so the question belongs in Unanswered), not
    because the customer needs a person, sent something sensitive, wrote in a switched-off language or the AI failed. */
export function isKnowledgeGap(input: { intent: Intent | null; kbIdsUsed: string[]; guards: string[] }): boolean {
  if (!input.intent || input.guards.includes("language_disabled")) return false;
  if (input.intent !== "visa_question" && HARD_HANDOFF_INTENTS.includes(input.intent)) return false;
  if (input.intent === "off_topic" || input.intent === "identity_question" || input.intent === "booking_interest") return false;
  return input.kbIdsUsed.length === 0;
}

/** How two askings of the same question are counted together: lower case, letters and numbers of any alphabet only. */
export const questionKey = (question: string) => question.toLowerCase().replace(/[^\p{L}\p{M}\p{N}\s]/gu, "").replace(/\s+/g, " ").trim().slice(0, 200);

/** The travel prompt says no emojis and the model adds them anyway, so they are taken out of what is sent. */
export function withoutEmojis(text: string): string {
  return text.replace(/(?![©®™])\p{Extended_Pictographic}|[‍️]|\p{Emoji_Modifier}/gu, "").replace(/ +([.,!?\n])/g, "$1").replace(/^ +| +$/gm, "").trim();
}
