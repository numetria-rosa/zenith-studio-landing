/* The Simulator's pure helpers: what it accepts back from the browser, the test questions it offers and the setup summary. */

import { containsSensitiveData } from "@/lib/whatsapp-umrah/agent/pre-guards";
import type { LeadFields } from "@/lib/whatsapp-umrah/agent/types";
import type { HandoffRules } from "./agent-rules";
import { isRecord } from "./kb/clean";
import { symbolFor, type Currency } from "./kb/money";
import { tripPreview, type TripFields } from "./kb/trip";
import { shortMoney } from "./leads";

export type SimTurn = { who: "customer" | "ai"; text: string };
export const MAX_SIM_MESSAGE = 1000;

/** The earlier turns of a test chat, as the agent reads a real one. The browser sends them, so they are cut to size, and a
    passport or card number typed earlier never goes back to the model. */
export function simHistory(input: unknown): string {
  if (!Array.isArray(input)) return "";
  return input
    .slice(-12)
    .flatMap((t) => (isRecord(t) && typeof t.text === "string" && t.text.trim() ? [{ who: t.who === "customer" ? "customer" : "ai", text: t.text.slice(0, 1500) }] : []))
    .map((t) => `${t.who === "customer" ? "Customer" : "AI"}: ${t.who === "customer" && containsSensitiveData(t.text) ? "[details withheld for security]" : t.text}`)
    .join("\n");
}

/** What earlier test turns learned about the customer, with anything unexpected dropped. */
export function simKnown(input: unknown): LeadFields {
  const r = isRecord(input) ? input : {};
  const text = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim().slice(0, 120) : undefined);
  const num = (v: unknown, max: number) => (typeof v === "number" && Number.isInteger(v) && v > 0 && v <= max ? v : undefined);
  const out: LeadFields = { travelDates: text(r.travelDates), travelers: num(r.travelers, 500), budgetGbp: num(r.budgetGbp, 10_000_000), departureCity: text(r.departureCity), hotelTier: text(r.hotelTier), packagePreference: text(r.packagePreference) };
  return Object.fromEntries(Object.entries(out).filter(([, v]) => v !== undefined)) as LeadFields;
}

/** Up to four questions built from the agency's own knowledge base, so each one has something real to find (or miss). */
export function testQuestions(a: { trips: TripFields[]; packages: string[]; faqs: string[]; currency: Currency; today?: Date }): string[] {
  const out = a.trips.slice(0, 2).map((t) => tripPreview(t, a.currency, a.today).question);
  if (a.packages[0]) out.push(`What is included in ${a.packages[0]}?`);
  if (a.faqs[0]) out.push(a.faqs[0]);
  return [...new Set(out)].slice(0, 4);
}

/** "Asked, or trip > £5k, or group 8+" for the setup card. */
export function handoffSummary(rules: HandoffRules, currency: Currency): string {
  return ["Asked", rules.tripValue.on ? `trip > ${shortMoney(rules.tripValue.over, symbolFor(currency))}` : "", rules.groupSize.on ? `group ${rules.groupSize.min}+` : "", rules.fewSeats.on ? "nearly full" : ""].filter(Boolean).join(", or ");
}
