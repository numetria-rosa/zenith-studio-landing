/* Custom trips: how an agency plans trips from scratch, filled in once in the knowledge base (WaAgentSettings.customTrips).
   Pure: the page, the checks on what a browser sends, and what the model is told. The chat itself is in ../custom-trip.ts. */

import { formatMoney, parseCount, parseMoney, type Currency } from "./money";
import { clean, cleanBool, cleanList, cleanOne, isRecord } from "./clean";
import { datesIn } from "../quote";
import type { ReplyWithin } from "../custom-trip-words";

export const LEVELS = ["comfort", "superior", "luxury"] as const;
export type Level = (typeof LEVELS)[number];
export const LEVEL_LABEL: Record<Level, string> = { comfort: "Comfort", superior: "Superior", luxury: "Luxury" };
export const REPLY_WITHIN = ["today", "1", "2", "3", "7"] as const satisfies readonly ReplyWithin[];
export const REPLY_LABEL: Record<ReplyWithin, string> = { today: "The same day", "1": "Within 1 working day", "2": "Within 2 working days", "3": "Within 3 working days", "7": "Within a week" };

/** The questions an agency can switch off. Place, dates, nights and travellers are always asked: nothing can be planned without them. */
export const OPTIONAL_QUESTIONS = ["budget", "departure", "mustSee", "style", "pace", "occasion", "past", "decide"] as const;
export type OptionalQuestion = (typeof OPTIONAL_QUESTIONS)[number];

export type GuideRow = { place: string; level: Level; /** "1 Jun – 31 Aug", or empty for the whole year. */ dates: string; low: number | null; high: number | null };

export type CustomTrips = {
  on: boolean;
  places: string[];
  notPlaces: string[];
  minNights: number | null;
  minNoticeDays: number | null;
  minBudget: number | null;
  maxGroup: number | null;
  fee: { amount: number | null; per: "trip" | "person"; /** When it is paid, and whether it comes off the price, in the agency's words. */ note: string; tell: boolean };
  priceMode: "pass" | "guide";
  rows: GuideRow[];
  flightsIncluded: boolean;
  /** What a child pays, as a percentage of an adult; null = no guide price when children travel. */
  childPercent: number | null;
  questions: Record<OptionalQuestion, boolean>;
  own: string[];
  replyWithin: ReplyWithin;
};

export const emptyCustomTrips = (): CustomTrips => ({
  on: false, places: [], notPlaces: [], minNights: null, minNoticeDays: null, minBudget: null, maxGroup: null,
  fee: { amount: null, per: "trip", note: "", tell: true },
  priceMode: "pass", rows: [], flightsIncluded: false, childPercent: null,
  questions: { budget: true, departure: true, mustSee: true, style: true, pace: true, occasion: true, past: false, decide: false },
  own: [], replyWithin: "1",
});

export const MAX_ROWS = 40;
export const MAX_OWN = 3;
const count = (v: unknown, max: number) => { const n = parseCount(v as string | number | null); return n === null || n < 1 || n > max ? null : n; };
const money = (v: unknown) => { const n = parseMoney(v as string | number | null); return n && n <= 10_000_000 ? n : null; };

export function cleanCustomTrips(input: unknown): CustomTrips {
  const d = emptyCustomTrips();
  const r = isRecord(input) ? input : {};
  const fee = isRecord(r.fee) ? r.fee : {};
  const q = isRecord(r.questions) ? r.questions : {};
  const child = typeof r.childPercent === "number" && r.childPercent >= 0 && r.childPercent <= 100 ? Math.round(r.childPercent) : null;
  return {
    on: cleanBool(r.on),
    places: cleanList(r.places, 40, 60),
    notPlaces: cleanList(r.notPlaces, 40, 60),
    minNights: count(r.minNights, 120),
    minNoticeDays: count(r.minNoticeDays, 730),
    minBudget: money(r.minBudget),
    maxGroup: count(r.maxGroup, 500),
    fee: { amount: money(fee.amount), per: cleanOne(fee.per, ["trip", "person"] as const, "trip"), note: clean(fee.note, 200), tell: typeof fee.tell === "boolean" ? fee.tell : d.fee.tell },
    priceMode: cleanOne(r.priceMode, ["pass", "guide"] as const, "pass"),
    rows: (Array.isArray(r.rows) ? r.rows.filter(isRecord) : []).slice(0, MAX_ROWS).map((x) => ({ place: clean(x.place, 60), level: cleanOne(x.level, LEVELS, "comfort"), dates: clean(x.dates, 40), low: money(x.low), high: money(x.high) })),
    flightsIncluded: cleanBool(r.flightsIncluded),
    childPercent: child,
    questions: Object.fromEntries(OPTIONAL_QUESTIONS.map((k) => [k, typeof q[k] === "boolean" ? q[k] : d.questions[k]])) as CustomTrips["questions"],
    own: cleanList(r.own, MAX_OWN, 160),
    replyWithin: cleanOne(r.replyWithin, REPLY_WITHIN, "1"),
  };
}

/** Why it can't be switched on yet, in the words the owner reads; null when it can. */
export function customTripsProblem(c: CustomTrips): string | null {
  if (!c.places.length) return "Add at least one place you plan trips to.";
  if (c.priceMode !== "guide") return null;
  if (!c.rows.length) return "Add at least one price to your guide, or choose to price every trip yourself.";
  if (c.rows.some((r) => !r.place || r.low === null || r.high === null)) return "Every line of your price guide needs a place, a lowest and a highest price.";
  if (c.rows.some((r) => r.dates && datesIn(r.dates).length !== 2)) return "Write the dates of a guide price like 1 Jun – 31 Aug, or leave them empty for all year.";
  if (c.rows.some((r) => r.low! > r.high!)) return "In your price guide, the lowest price can't be above the highest.";
  return null;
}

/** What the model is told about the agency's own rules. The guide prices are left out on purpose: code states them (../custom-trip.ts). */
export function customRulesText(c: CustomTrips, currency: Currency): string {
  const limits = [
    c.minNights && `shortest trip ${c.minNights} nights`,
    c.minNoticeDays && `at least ${c.minNoticeDays} days before departure`,
    c.minBudget && `smallest budget ${formatMoney(c.minBudget, currency)} in total`,
    c.maxGroup && `largest group ${c.maxGroup} people`,
  ].filter(Boolean);
  return [
    `Places they plan trips to: ${c.places.join(", ")}.`,
    c.notPlaces.length ? `Places they do NOT plan: ${c.notPlaces.join(", ")}.` : "",
    limits.length ? `Their limits: ${limits.join("; ")}.` : "",
    c.fee.amount ? `Planning fee: ${formatMoney(c.fee.amount, currency)} per ${c.fee.per}.${c.fee.note ? ` ${c.fee.note}` : ""}` : "",
  ].filter(Boolean).join("\n");
}
