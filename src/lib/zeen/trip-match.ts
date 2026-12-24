/* Smart package matching. When a customer gives a budget, Zeen is handed up to five of the agency's own trips that fit it,
   worked out here from the trips' seasons, departure seats and the occasions calendar. The model only words the result: it is
   told these are the only trips to suggest, so it cannot invent one or go over the budget. Pure; loading is in agent-travel.ts. */

import { toAsciiDigits } from "@/lib/whatsapp-umrah/agent/digits";
import type { OccasionInput } from "@/lib/whatsapp-umrah/occasions";
import { formatMoney, type Currency } from "./kb/money";
import { fromPrice, parseDay, shortDay, tripAvailability, seatStatus, type TripFields } from "./kb/trip";
import { englishMonths, seasonFor } from "./quote";

export const MAX_MATCHES = 5;

const MONTH_NAMES = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
const DAY = 86_400_000;

/** "under £2,000", "budget of 1500", "up to 3k": the amount the customer named, or null. */
export function budgetIn(message: string): number | null {
  const text = toAsciiDigits(message);
  const m = text.match(/(?:under|below|up to|upto|max(?:imum)?(?: of)?|within|budget(?: is| of| around| about)?|around|about|less than|no more than|up to a max of)\s*(?:of\s*)?(?:[£$€]|gbp|usd|eur|cad|aed|sar)?\s*(\d{1,3}(?:[,.]\d{3})+|\d+)(?:\s*(k)\b)?/i);
  if (!m) return null;
  const n = Number(m[1]!.replace(/[,.](?=\d{3})/g, "")) * (m[2] ? 1000 : 1);
  return Number.isFinite(n) && n >= 50 ? n : null;
}

const PER_PERSON = /\b(?:per person|pp|each|a head|per head|p\/p|per adult)\b/i;
const ASKS_OPTIONS = /\b(?:recommend|suggest|options?|ideas?|what (?:do you|have you|can)|any (?:trips?|holidays?|packages?|deals?)|show me|looking for|where (?:can|should)|cheapest|something)\b/i;

/** Is this message a request for suggestions that a budget can narrow down? A budget named in the message, or one known from earlier. */
export function wantsMatches(message: string, knownBudget?: number): boolean {
  return budgetIn(message) !== null || (!!knownBudget && ASKS_OPTIONS.test(message));
}

/** The occasion the customer named ("Ramadan", "Eid"), by its name without the year, or null. */
export function occasionIn(message: string, occasions: OccasionInput[]): OccasionInput | null {
  const said = message.toLowerCase();
  const stem = (n: string) => n.toLowerCase().replace(/\b(19|20)\d{2}\b/g, "").replace(/[^\p{L}\p{N} ]+/gu, " ").replace(/\s+/g, " ").trim();
  const hits = occasions.filter((o) => { const s = stem(o.name); return s.length >= 4 && said.includes(s); });
  return hits.sort((a, b) => stem(b.name).length - stem(a.name).length)[0] ?? null;
}

export type TripMatch = {
  id: string;
  name: string;
  destination: string;
  perPerson: number;
  seasonName: string | null;
  exactSeason: boolean;
  total: number | null;
  fewLeft: { seats: number; date: string } | null;
  note: string | null;
  inWindow: boolean;
};

export type MatchRequest = {
  message: string;
  budget: number | null;
  adults: number | null;
  /** True when children or infants travel: the group total is then not worked out here. */
  mixedParty: boolean;
  travelDates?: string | null;
  occasions: OccasionInput[];
  today?: Date;
};

export type MatchOutcome = { matches: TripMatch[]; cheapest: TripMatch | null; occasion: OccasionInput | null; budget: number | null; basis: "person" | "group"; adults: number | null };

const monthOf = (text: string): number | null => {
  const t = englishMonths(text).toLowerCase();
  const i = MONTH_NAMES.findIndex((m) => new RegExp(`\\b${m.slice(0, 3)}[a-z]*\\b`).test(t) && (m !== "march" || /\bmar(?:ch)?\b/.test(t)) && (m !== "may" || /\bmay\b/.test(t)));
  return i >= 0 ? i : null;
};

export function matchTrips(trips: { id: string; fields: TripFields }[], req: MatchRequest): MatchOutcome {
  const today = req.today ?? new Date();
  const start = Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate());
  const occasion = occasionIn(req.message, req.occasions);
  const dateText = occasion ? MONTH_NAMES[occasion.startDate.getUTCMonth()]! : (req.travelDates || req.message);
  const wantMonth = occasion ? occasion.startDate.getUTCMonth() : monthOf(dateText);
  const people = req.adults && !req.mixedParty ? req.adults : null;
  // A budget is for the whole group unless it says per person (or the group size is unknown).
  const basis: "person" | "group" = people && people > 1 && !PER_PERSON.test(req.message) ? "group" : "person";

  const found: TripMatch[] = [];
  for (const { id, fields: t } of trips) {
    if (tripAvailability(t) === "sold_out") continue;
    const head = people ?? 1;
    if (t.minTravellers !== null && head < t.minTravellers) continue;
    if (t.maxTravellers !== null && head > t.maxTravellers) continue;
    if (t.askTeamGroups && head >= 8) continue;

    const idx = t.seasons.length ? seasonFor(t.seasons, dateText) : null;
    const season = idx !== null ? t.seasons[idx] : undefined;
    const pp = season?.adult ?? fromPrice(t);
    if (pp === null || pp === undefined) continue;
    const total = people ? pp * people : null;
    if (req.budget !== null && (basis === "group" ? (total ?? pp) : pp) > req.budget) continue;

    // Departures: inside the occasion (a week either side), else in the asked month; the closest one with room.
    let inWindow = false;
    let fewLeft: TripMatch["fewLeft"] = null;
    let note: string | null = null;
    if (t.departureMode === "fixed") {
      const deps = t.departures
        .map((d) => ({ d, day: parseDay(d.date) }))
        .filter((x): x is { d: (typeof t.departures)[number]; day: Date } => !!x.day && x.day.getTime() >= start && (x.d.seats ?? 1) > 0);
      const fits = deps.filter(({ day }) => occasion
        ? day.getTime() >= occasion.startDate.getTime() - 7 * DAY && day.getTime() <= (occasion.endDate ?? occasion.startDate).getTime() + 7 * DAY
        : wantMonth === null || day.getUTCMonth() === wantMonth);
      if ((occasion || wantMonth !== null) && fits.length === 0) continue; // no departure when they want to go
      inWindow = fits.length > 0 && (!!occasion || wantMonth !== null);
      const low = (fits.length ? fits : deps).filter((x) => x.d.seats !== null && seatStatus(x.d.seats) === "few").sort((a, b) => a.day.getTime() - b.day.getTime())[0];
      if (low) fewLeft = { seats: low.d.seats!, date: `${shortDay(low.day)} ${low.day.getUTCFullYear()}` };
    } else if (t.departureMode === "request") {
      note = "the team confirms the dates";
    }
    found.push({ id, name: t.name, destination: t.destination, perPerson: pp, seasonName: season?.name || null, exactSeason: !!season, total, fewLeft, note, inWindow });
  }

  // Trips with a confirmed departure in the window first (an any-date trip has none to confirm), then the lower price.
  found.sort((a, b) => Number(b.inWindow) - Number(a.inWindow) || a.perPerson - b.perPerson);
  let cheapest: TripMatch | null = null;
  if (found.length === 0 && req.budget !== null) {
    // Nothing fits: name the cheapest open trip so the customer hears the real starting point.
    const all = trips
      .filter((x) => tripAvailability(x.fields) !== "sold_out")
      .map((x) => ({ id: x.id, name: x.fields.name, destination: x.fields.destination, pp: fromPrice(x.fields) }))
      .filter((x): x is { id: string; name: string; destination: string; pp: number } => x.pp !== null)
      .sort((a, b) => a.pp - b.pp)[0];
    if (all) cheapest = { id: all.id, name: all.name, destination: all.destination, perPerson: all.pp, seasonName: null, exactSeason: false, total: null, fewLeft: null, note: null, inWindow: false };
  }
  return { matches: found.slice(0, MAX_MATCHES), cheapest, occasion, budget: req.budget, basis, adults: people };
}

/** The block the model reads. Empty when there is nothing to say (no trips, or no budget asked about). */
export function matchPrompt(o: MatchOutcome, currency: Currency): string {
  const money = (n: number) => formatMoney(n, currency);
  const head = "TRIP MATCHES FOR THIS CUSTOMER (worked out in code from the agency's own trips, seasons, seats and occasions calendar. Suggest ONLY trips from this list, never more than it lists, and never one that is not on it. Use these exact prices. Do not mention that a list was prepared.):";
  const budgetText = o.budget !== null ? `${money(o.budget)} ${o.basis === "group" ? `for ${o.adults} people` : "per person"}` : null;
  if (o.matches.length === 0) {
    if (o.cheapest && budgetText) return `${head}\nNo open trip fits ${budgetText}. The cheapest the agency has is ${o.cheapest.name} (${o.cheapest.destination}) from ${money(o.cheapest.perPerson)} per person. Say plainly nothing fits that budget, mention this one as the closest, and offer to have the team look for something else. Do not suggest anything else.`;
    return "";
  }
  const lines = o.matches.map((m, i) => {
    const bits = [`${i + 1}. ${m.name}${m.destination ? ` (${m.destination})` : ""}: ${m.exactSeason ? "" : "from "}${money(m.perPerson)} per person${m.seasonName && m.exactSeason ? ` in ${m.seasonName}` : ""}`];
    if (m.total !== null && o.adults && o.adults > 1) bits.push(`about ${money(m.total)} for ${o.adults} adults`);
    if (m.fewLeft) bits.push(`FEW LEFT: only ${m.fewLeft.seats} seat${m.fewLeft.seats === 1 ? "" : "s"} left on ${m.fewLeft.date}, so say it is selling fast`);
    if (m.note) bits.push(m.note);
    if (o.occasion && m.inWindow) bits.push(`departs around ${o.occasion.name}`);
    return bits.join("; ");
  });
  return [head, budgetText ? `Budget: ${budgetText}. Every trip below is within it.` : "", o.occasion ? `The customer asked about ${o.occasion.name}; these trips have departures around it.` : "", ...lines].filter(Boolean).join("\n");
}
