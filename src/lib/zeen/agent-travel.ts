/* Loads what the travel rules in agent-rules.ts need. Every query is for one agency. */

import { db } from "@/lib/db";
import { containsSensitiveData } from "@/lib/whatsapp-umrah/agent/pre-guards";
import type { KbSource, LeadFields } from "@/lib/whatsapp-umrah/agent/types";
import { cleanRules, groupFrom, groupPackageLine, packagesFor, questionKey, ruleHit, travellersIn, tripValue, type Group, type GroupPackage, type HandoffRules } from "./agent-rules";
import { cleanCustomTrips, customTripsProblem, type CustomTrips } from "./kb/custom";
import { cleanFaq } from "./kb/faq";
import type { Currency } from "./kb/money";
import { cleanPackage } from "./kb/package";
import { cleanTrip } from "./kb/trip";
import { loadOccasions } from "@/lib/whatsapp-umrah/occasions";
import { budgetIn, matchPrompt, matchTrips, wantsMatches } from "./trip-match";
import { briefLines, type TripBrief } from "./custom-trip";
import type { PricedPackage, PricedTrip } from "./trip-quote";
import { agencyCurrency } from "./kb/store";

export type TravelContext = { rules: HandoffRules; currency: Currency; group: Group | null; matches: GroupPackage[]; /** Trips offered for this budget that are nearly full. */ fewLeft: { name: string; seats: number; date: string }[]; promptLine: string; matchLine: string; trips: PricedTrip[]; packages: PricedPackage[]; /** How the agency plans trips from scratch; null when it is off. */ custom: CustomTrips | null };

export async function loadTravelContext(agencyId: string, message: string, known?: LeadFields): Promise<TravelContext> {
  const [settings, currency, docs] = await Promise.all([
    db.waAgentSettings.findUnique({ where: { agencyId }, select: { handoffRules: true, customTrips: true } }),
    agencyCurrency(agencyId),
    db.waKbDocument.findMany({ where: { agencyId, kind: { in: ["TRIP", "GROUP_PACKAGE"] }, status: "LIVE" }, take: 200, select: { id: true, kind: true, fields: true } }),
  ]);
  const trips = docs.filter((d) => d.kind === "TRIP").map((d) => ({ id: d.id, fields: cleanTrip(d.fields) }));
  const packages = docs.filter((d) => d.kind === "GROUP_PACKAGE").map((d) => ({ id: d.id, fields: cleanPackage(d.fields) }));
  const custom = cleanCustomTrips(settings?.customTrips);
  const group = groupFrom(message, known?.travelers);
  const matches = packagesFor(group, packages.map((p) => ({ ...p.fields, id: p.id })));
  // Smart package matching: only when the customer gives a budget (or asks for options and gave one earlier).
  let matchLine = "";
  let fewLeft: TravelContext["fewLeft"] = [];
  if (trips.length && wantsMatches(message, known?.budgetGbp)) {
    const outcome = matchTrips(trips, { message, budget: budgetIn(message) ?? known?.budgetGbp ?? null, adults: group?.adults ?? null, mixedParty: !!group && group.children + group.infants > 0, travelDates: known?.travelDates, occasions: await loadOccasions(agencyId) });
    matchLine = matchPrompt(outcome, currency);
    fewLeft = outcome.matches.flatMap((m) => (m.fewLeft ? [{ name: m.name, ...m.fewLeft }] : []));
  }
  return { rules: cleanRules(settings?.handoffRules, currency), currency, group, matches, fewLeft, promptLine: groupPackageLine(matches, currency), matchLine, trips, packages, custom: custom.on && !customTripsProblem(custom) ? custom : null };
}

/** Why a reply Zeen is about to send should also bring a person in: an answer marked "then hand over", or an owner rule. */
export async function teamReasonFor(agencyId: string, context: Pick<TravelContext, "rules" | "currency" | "group" | "matches" | "fewLeft">, reply: string, fields: LeadFields | null, sources: KbSource[], quoted?: { total: number; travellers: number }): Promise<string | null> {
  const faqIds = sources.filter((s) => s.kind === "FAQ").map((s) => s.id);
  if (faqIds.length) {
    const faqs = await db.waKbDocument.findMany({ where: { agencyId, id: { in: faqIds } }, select: { title: true, fields: true } });
    const flagged = faqs.find((f) => cleanFaq(f.fields).handoffAfter);
    if (flagged) return `answered "${flagged.title}", which you set to hand over afterwards`;
  }
  // "I'll check with the team" after a part answer: someone has to hear it, or nobody gets back to the customer.
  // ponytail: English wording only, like the other phrase checks.
  if (/\b(?:I|we)(?:['’]ll| will) check\b/i.test(reply)) return "Zeen told the customer it will check, so they are waiting to hear from you";
  // A calculated quote is the exact head count and value; otherwise they are read from the chat.
  const travellers = quoted?.travellers ?? travellersIn(context.group, fields);
  const value = quoted ? Math.max(quoted.total, fields?.budgetGbp ?? 0) : tripValue({ budget: fields?.budgetGbp, travellers, reply, matches: context.matches });
  // Only a nearly full trip the reply actually offers counts, not every one that was matched.
  const lower = reply.toLowerCase();
  const fewLeft = context.fewLeft.find((t) => lower.includes(t.name.toLowerCase())) ?? null;
  return ruleHit(context.rules, { travellers, value, fewLeft }, context.currency);
}

/** Adds a question to Unanswered, or counts it again. One that was dealt with before and is still unanswered re-opens. */
export async function recordUnanswered(agencyId: string, question: string, askedBy: string | null): Promise<boolean> {
  const text = question.replace(/\s+/g, " ").trim().slice(0, 500);
  const key = questionKey(text);
  // A passport or card number never goes anywhere searchable.
  if (key.length < 4 || containsSensitiveData(text)) return false;
  await db.waUnansweredQuestion.upsert({
    where: { agencyId_key: { agencyId, key } },
    create: { agencyId, question: text, key, lastAskedBy: askedBy },
    update: { count: { increment: 1 }, lastAskedAt: new Date(), lastAskedBy: askedBy, status: "OPEN", resolvedAt: null, documentId: null },
  });
  return true;
}

/** A custom trip brief as label and value, by the agency's own settings and currency. */
export async function briefRows(agencyId: string, brief: TripBrief): Promise<[string, string][]> {
  const [settings, currency] = await Promise.all([db.waAgentSettings.findUnique({ where: { agencyId }, select: { customTrips: true } }), agencyCurrency(agencyId)]);
  return briefLines(brief, cleanCustomTrips(settings?.customTrips), currency);
}
/** The same, as the lines of an email. */
export const briefText = async (agencyId: string, brief: TripBrief) => `\n${(await briefRows(agencyId, brief)).map(([label, value]) => `- ${label}: ${value}`).join("\n")}`;
