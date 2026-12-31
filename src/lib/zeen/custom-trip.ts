/* A custom trip chat. The model only reads what the client said (CUSTOM_TRIP_SCHEMA); everything else happens here: which
   question comes next, the guide price from the agency's own figures, the closing message and the brief the advisor gets.
   So a question is never asked twice for nothing, and no price can be sent that the agency did not write. Pure. */

import { LANGUAGES, type Language } from "@/lib/whatsapp-umrah/agent/types";
import { guessLanguage } from "@/lib/whatsapp-umrah/agent/language";
import { clean, cleanList, isRecord } from "./kb/clean";
import { customRulesText, LEVEL_LABEL, LEVELS, type CustomTrips, type Level } from "./kb/custom";
import { formatMoney, type Currency } from "./kb/money";
import { travelStart } from "./leads";
import { englishMonths } from "./quote";
import { covers } from "./trip-quote";
import { CUSTOM_WORDS, type QuestionKey } from "./custom-trip-words";

/** What the client has said about the trip they want. */
export type TripWish = {
  destinations: string[];
  dates: string | null;
  nights: number | null;
  adults: number | null;
  childAges: number[];
  childrenWithoutAge: number | null;
  budget: number | null;
  budgetPer: "total" | "person" | null;
  /** "EUR", when the client named a currency. */
  budgetCurrency: string | null;
  departureCity: string | null;
  flights: boolean | null;
  style: Level | null;
  pace: string | null;
  mustSee: string[];
  occasion: string | null;
  past: string | null;
  decideBy: string | null;
  notes: string[];
  /** Questions the client can't or won't answer. */
  unsure: QuestionKey[];
};

/** The wish plus where the chat has got to. Kept on the lead (WaLead.brief). */
export type TripBrief = TripWish & {
  asked: Partial<Record<QuestionKey, number>>;
  ownAsked: string[];
  extraTurns: number;
  /** Questions of the client's that Zeen could not answer safely, for the advisor. */
  openQuestions: string[];
  guide: { low: number; high: number } | null;
  done: boolean;
};

const QUESTION_KEYS: QuestionKey[] = ["place", "dates", "nights", "people", "childAges", "budget", "departure", "mustSee", "style", "pace", "occasion", "past", "decide"];
const text = { type: ["string", "null"] } as const;
const whole = { type: ["integer", "null"] } as const;
// Nullable, because the small model sometimes writes null for an empty list and the whole answer was then refused (seen live, 2026-12-30).
const texts = { type: ["array", "null"], items: { type: "string" } } as const;
export const CUSTOM_TRIP_SCHEMA = {
  type: ["object", "null"],
  properties: {
    destinations: texts, dates: text, nights: whole, adults: whole, childAges: { type: ["array", "null"], items: { type: "integer" } }, childrenWithoutAge: whole,
    budget: whole, budgetPer: text, budgetCurrency: text, departureCity: text, flights: { type: ["boolean", "null"] },
    style: text, pace: text, mustSee: texts, occasion: text, past: text, decideBy: text, notes: texts,
    unsure: texts, finished: { type: "boolean" },
  },
  required: ["destinations", "dates", "nights", "adults", "childAges", "childrenWithoutAge", "budget", "budgetPer", "budgetCurrency", "departureCity", "flights", "style", "pace", "mustSee", "occasion", "past", "decideBy", "notes", "unsure", "finished"],
  additionalProperties: false,
} as const;

const NOTHING: TripWish = { destinations: [], dates: null, nights: null, adults: null, childAges: [], childrenWithoutAge: null, budget: null, budgetPer: null, budgetCurrency: null, departureCity: null, flights: null, style: null, pace: null, mustSee: [], occasion: null, past: null, decideBy: null, notes: [], unsure: [] };
export const emptyBrief = (): TripBrief => ({ ...structuredClone(NOTHING), asked: {}, ownAsked: [], extraTurns: 0, openQuestions: [], guide: null, done: false });

const int = (v: unknown, min: number, max: number) => (typeof v === "number" && Number.isInteger(v) && v >= min && v <= max ? v : null);
/** One text where a list was asked for is a list of one. */
const listed = (v: unknown) => (typeof v === "string" ? [v] : v);
const line = (v: unknown, max = 120) => { const s = clean(v, max); return s && !/^(?:null|none|unknown|n\/a|not sure)$/i.test(s) ? s : null; };

/** A wish from the model, the database or the Simulator's browser, with anything unexpected dropped. */
export function cleanWish(input: unknown): TripWish {
  const r = isRecord(input) ? input : {};
  const ages = (Array.isArray(r.childAges) ? r.childAges : []).filter((a): a is number => int(a, 0, 17) !== null).slice(0, 20);
  return {
    destinations: cleanList(listed(r.destinations), 10, 60), dates: line(typeof r.dates === "string" ? englishMonths(r.dates) : null), nights: int(r.nights, 1, 180), adults: int(r.adults, 1, 500), childAges: ages,
    childrenWithoutAge: int(r.childrenWithoutAge, 1, 50), budget: int(r.budget, 1, 100_000_000), budgetPer: r.budgetPer === "total" || r.budgetPer === "person" ? r.budgetPer : null,
    budgetCurrency: typeof r.budgetCurrency === "string" && /^[a-z]{3}$/i.test(r.budgetCurrency.trim()) ? r.budgetCurrency.trim().toUpperCase() : null,
    departureCity: line(r.departureCity, 60), flights: typeof r.flights === "boolean" ? r.flights : null, style: LEVELS.find((l) => l === r.style) ?? null, pace: line(r.pace),
    mustSee: cleanList(listed(r.mustSee), 12, 120), occasion: line(r.occasion), past: line(r.past, 200), decideBy: line(r.decideBy), notes: cleanList(listed(r.notes), 12, 200),
    unsure: QUESTION_KEYS.filter((k) => Array.isArray(r.unsure) && r.unsure.includes(k)),
  };
}

export function cleanBrief(input: unknown): TripBrief | null {
  if (!isRecord(input)) return null;
  const asked = isRecord(input.asked) ? input.asked : {};
  const g = isRecord(input.guide) ? input.guide : null;
  const low = int(g?.low, 1, 1e9), high = int(g?.high, 1, 1e9);
  return {
    ...cleanWish(input),
    asked: Object.fromEntries(QUESTION_KEYS.flatMap((k) => { const n = int(asked[k], 1, 9); return n ? [[k, n]] : []; })),
    ownAsked: cleanList(input.ownAsked, 5, 160), extraTurns: int(input.extraTurns, 0, 9) ?? 0, openQuestions: cleanList(input.openQuestions, 10, 300),
    guide: low && high ? { low, high } : null, done: input.done === true,
  };
}

const plain = (s: string) => s.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
/** "Tuscany, Italy" is Italy, and "Italy" is "Italy and Sicily": one name holds the other as whole words. */
export const samePlace = (a: string, b: string) => { const x = plain(a), y = plain(b); return !!x && !!y && (` ${x} `.includes(` ${y} `) || ` ${y} `.includes(` ${x} `)); };
const both = (a: string[], b: string[], max: number) => { const out = [...a]; for (const s of b) if (!out.some((o) => plain(o) === plain(s))) out.push(s); return out.slice(0, max); };

/** Adds what this message said. A new answer replaces the old one; lists of wishes grow. */
export function mergeWish(old: TripWish, now: TripWish): TripWish {
  const merged = Object.fromEntries(Object.keys(NOTHING).map((k) => { const key = k as keyof TripWish; const v = now[key]; return [key, v === null || (Array.isArray(v) && !v.length) ? old[key] : v]; })) as TripWish;
  if (now.childAges.length) merged.childrenWithoutAge = now.childrenWithoutAge;
  return { ...merged, mustSee: both(old.mustSee, now.mustSee, 12), notes: both(old.notes, now.notes, 12), unsure: [...new Set([...old.unsure, ...now.unsure])] };
}

const children = (w: TripWish) => w.childAges.length + (w.childrenWithoutAge ?? 0);

function answered(w: TripWish, k: QuestionKey): boolean {
  if (w.unsure.includes(k)) return true;
  switch (k) {
    case "place": return w.destinations.length > 0;
    case "dates": return !!w.dates;
    case "nights": return w.nights !== null;
    case "people": return w.adults !== null;
    case "childAges": return !w.childrenWithoutAge;
    case "budget": return w.budget !== null;
    case "departure": return !!w.departureCity || w.flights === false;
    case "mustSee": return w.mustSee.length > 0;
    case "style": return !!w.style;
    case "pace": return !!w.pace;
    case "occasion": return !!w.occasion;
    case "past": return !!w.past;
    case "decide": return !!w.decideBy;
  }
}

const NEEDED: QuestionKey[] = ["place", "dates", "nights", "people", "childAges", "budget", "departure"];
const EXTRA: QuestionKey[] = ["mustSee", "style", "pace", "occasion", "past", "decide"];
const asksIt = (c: CustomTrips, k: QuestionKey) => !(k in c.questions) || c.questions[k as keyof CustomTrips["questions"]];
export const missing = (w: TripWish, c: CustomTrips) => NEEDED.filter((k) => asksIt(c, k) && !answered(w, k));

/** The agency's own guide for this trip, for the whole group: null unless every place, the nights and the travellers are known
    and priced. Unknown style, season or split between places only makes the range wider. */
export function guidePrice(c: CustomTrips, w: TripWish): { low: number; high: number } | null {
  if (c.priceMode !== "guide" || !w.nights || !w.adults || !w.destinations.length) return null;
  const kids = children(w);
  if (kids && c.childPercent === null) return null;
  const rows: { low: number; high: number }[] = [];
  for (const place of w.destinations) {
    let own = c.rows.filter((r) => r.low !== null && r.high !== null && samePlace(r.place, place));
    if (w.style && own.some((r) => r.level === w.style)) own = own.filter((r) => r.level === w.style);
    // ponytail: a month that is only partly in a season counts as outside it; the reply says it is an estimate.
    // A date inside a season with its own line uses that line; with no date, every season counts.
    if (w.dates) {
      const inSeason = own.filter((r) => r.dates && covers(r.dates, w.dates!));
      const allYear = own.filter((r) => !r.dates);
      const hasDate = own.some((r) => r.dates) && !inSeason.length && !allYear.length;
      if (hasDate) return null;
      own = inSeason.length ? inSeason : allYear.length ? allYear : own;
    }
    if (!own.length) return null;
    rows.push({ low: Math.min(...own.map((r) => r.low!)), high: Math.max(...own.map((r) => r.high!)) });
  }
  const people = w.adults + (kids * (c.childPercent ?? 0)) / 100;
  return { low: Math.floor((Math.min(...rows.map((r) => r.low)) * w.nights * people) / 50) * 50, high: Math.ceil((Math.max(...rows.map((r) => r.high)) * w.nights * people) / 50) * 50 };
}

/** The budget as the client gave it: "€3,000" to an agency that works in pounds stays euros, and is never converted. */
const budgetText = (w: TripWish, currency: Currency) => (foreignBudget(w, currency) ? `${w.budgetCurrency} ${w.budget!.toLocaleString("en-GB")}` : formatMoney(w.budget!, currency));
const foreignBudget = (w: TripWish, currency: Currency) => !!w.budgetCurrency && w.budgetCurrency !== currency;
/** The whole group's budget in the agency's own money; null when that can't be known, as with another currency. */
export const budgetTotal = (w: TripWish, currency: Currency) => (w.budget === null || foreignBudget(w, currency) ? null : w.budgetPer === "person" ? (w.adults ? w.budget * (w.adults + children(w)) : null) : w.budget);

/** What the advisor should notice: the agency's own limits, and places it did not list. */
export function briefFlags(c: CustomTrips, w: TripWish, guide: TripBrief["guide"], currency: Currency, now = new Date()): string[] {
  const out: string[] = [];
  const unknown = w.destinations.filter((d) => !c.places.some((p) => samePlace(p, d)));
  if (unknown.length) out.push(`${unknown.join(", ")} is not on your list of places`);
  if (c.minNights && w.nights && w.nights < c.minNights) out.push(`shorter than your minimum of ${c.minNights} nights`);
  const start = travelStart(w.dates, now);
  if (c.minNoticeDays && start && (start.getTime() - now.getTime()) / 86_400_000 < c.minNoticeDays) out.push(`leaves sooner than your ${c.minNoticeDays} days' notice`);
  const budget = budgetTotal(w, currency);
  if (w.budget !== null && foreignBudget(w, currency)) out.push(`budget is in ${w.budgetCurrency}, not your currency`);
  if (c.minBudget && budget !== null && budget < c.minBudget) out.push(`budget below your minimum of ${formatMoney(c.minBudget, currency)}`);
  const group = (w.adults ?? 0) + children(w);
  if (c.maxGroup && group > c.maxGroup) out.push(`larger than your maximum group of ${c.maxGroup}`);
  if (guide && budget !== null && budget < guide.low) out.push("budget below your guide price");
  return out;
}

const QUESTION_LABEL: Record<QuestionKey, string> = { place: "Place", dates: "Dates", nights: "Nights", people: "Travellers", childAges: "Children's ages", budget: "Budget", departure: "Leaving from", mustSee: "Must see", style: "Hotel style", pace: "Pace", occasion: "Occasion", past: "Past trips", decide: "Decides by" };
export const BRIEF_LABELS = [...Object.values(QUESTION_LABEL), "Guide price given", "Notes", "Questions for you", "Check", "Still to ask"] as const;

/** The brief as label and value, for the email and the inbox. */
export function briefLines(b: TripBrief, c: CustomTrips, currency: Currency, now = new Date()): [string, string][] {
  const L = QUESTION_LABEL;
  const kids = children(b);
  const people = b.adults === null && !kids ? "" : [b.adults !== null && `${b.adults} adult${b.adults === 1 ? "" : "s"}`, kids && `${kids} child${kids === 1 ? "" : "ren"}`].filter(Boolean).join(", ");
  const flags = briefFlags(c, b, b.guide, currency, now);
  const open = b.done ? missing(b, c) : NEEDED.filter((k) => asksIt(c, k) && !answered(b, k));
  const notAsked = b.done ? c.own.filter((q) => !b.ownAsked.includes(q)) : [];
  const rows: [string, string | null | undefined | false][] = [
    [L.place, b.destinations.join(", ")], [L.dates, b.dates], [L.nights, b.nights !== null && String(b.nights)], [L.people, people], [L.childAges, b.childAges.join(", ")],
    [L.budget, b.budget !== null && `${budgetText(b, currency)}${b.budgetPer === "person" ? " per person" : b.budgetPer === "total" ? " in total" : ""}`],
    [L.departure, [b.departureCity, b.flights === true ? "flights wanted" : b.flights === false ? "no flights needed" : ""].filter(Boolean).join(", ")],
    [L.style, b.style && LEVEL_LABEL[b.style]], [L.pace, b.pace], [L.mustSee, b.mustSee.join("; ")], [L.occasion, b.occasion], [L.past, b.past], [L.decide, b.decideBy],
    ["Guide price given", b.guide && `${formatMoney(b.guide.low, currency)} to ${formatMoney(b.guide.high, currency)} in total`],
    ["Notes", b.notes.join("; ")], ["Questions for you", b.openQuestions.join("; ")], ["Check", flags.join("; ")], ["Still to ask", [...open.map((k) => L[k]), ...notAsked].join(", ")],
  ];
  return rows.filter((r): r is [string, string] => !!r[1]);
}

/** "Italy, 10 nights, June, 2 adults" */
export const briefTitle = (b: TripWish) => [b.destinations.join(" and ") || "place not decided", b.nights && `${b.nights} nights`, b.dates, b.adults && `${b.adults} adult${b.adults === 1 ? "" : "s"}`, children(b) && `${children(b)} child${children(b) === 1 ? "" : "ren"}`].filter(Boolean).join(", ");

/** The lines of a ready made trip or package (tripToText, packageToText) that are enough to offer it. */
export const basicLines = (doc: string) => doc.split("\n").filter((l) => /^(?:Trip|Destination|Type|Length|From price|Package|Based on trip|Price for the whole group):/.test(l)).join("\n");

/** The block that turns custom trips on for the model. Only agencies that switched it on get it. */
export function customPrompt(c: CustomTrips, brief: TripBrief | null, currency: Currency): string {
  const known = brief ? briefLines({ ...brief, guide: null }, c, currency).filter(([l]) => !["Check", "Still to ask", "Questions for you"].includes(l)).map(([l, v]) => `${l}: ${v}`).join("; ") : "";
  const rules = customRulesText(c, currency);
  return `CUSTOM TRIPS. This agency also plans trips from scratch. These lines win over rules 6, 10 and 11 for a trip the client wants planned:
${rules}
- If a ready made trip in the knowledge base fits what they ask, answer with it as usual and set customTrip to null. Otherwise, when they describe or ask for a trip (a place, a kind of holiday, "plan us something"), fill customTrip with everything they have said so far. If they want something other than the ready made trips, that is a custom trip too.
- For a place on the list they do NOT plan, say so kindly, name a few places they do plan, and set customTrip to null.
- customTrip: write every field, in English, only what the client said, else null. dates like "14 June" or "June"; nights: "a week" is 7, "ten days" is 9; childrenWithoutAge = children whose age they did not give; budgetPer = "person" or "total", null if unclear; budgetCurrency = EUR, GBP, USD or another code only if they named it ("$" alone is null); flights = null until they mention flights, false only if they say they need none; style = comfort, superior or luxury; mustSee = things to see or do; notes = a list of anything else that matters, no health details unless they ask you to pass them on; unsure = what they can't or won't answer, from: place, dates, nights, people, childAges, budget, departure, mustSee, style, pace, occasion, past, decide; finished = false, and true only when this message says that is all or asks you to pass it on.
- With customTrip filled, "reply" is one short friendly sentence, never a list of what they told you, plus the answer to their question if the facts above or the knowledge base answer it. Ask NO question and never say you'll check, never give an itinerary, a price or a promise that the trip is available: the system adds the next question, the price guide and the hand over itself.
- If their wish is outside one of the limits, say the limit kindly and that their advisor will decide.${brief ? `\nTHE CLIENT IS ALREADY PLANNING A CUSTOM TRIP${brief.done ? " (already passed to their advisor)" : ""}. So far: ${known || "nothing yet"}. A short answer such as "10" or "2 of us" belongs to the last question asked. Fill customTrip again with the new details, unless this message is about something else.` : ""}`;
}

/** The model's words without its questions: those are asked here. */
export const statementsOnly = (reply: string) => reply.split("\n").map((l) => l.split(/(?<=[.!?؟。])\s+/).filter((s) => !/[?？؟][*"')\s]*$/.test(s)).join(" ").trim()).join("\n").replace(/\n{3,}/g, "\n\n").trim();

const fill = (s: string, values: Record<string, string>) => s.replace(/\{(\w+)\}/g, (_, k: string) => values[k] ?? "");

export type CustomTurn = { text: string; brief: TripBrief; /** Set when the advisor takes over now. */ team: string | null };

/** One client message in a custom trip chat. `said` is the model's checked reply, or null when it failed the checks. */
export function customTurn(a: { settings: CustomTrips; currency: Currency; saved: TripBrief | null; read: unknown; said: string | null; message: string; language: Language; now?: Date }): CustomTurn | null {
  const c = a.settings;
  const read = cleanWish(a.read);
  read.destinations = read.destinations.filter((d) => !c.notPlaces.some((p) => plain(p) === plain(d)));
  const old = a.saved ?? emptyBrief();
  // A client can only decline a question they were asked: the model listed the budget here on a first message (seen in tests, 2026-12-30).
  read.unsure = read.unsure.filter((k) => old.asked[k]);
  const brief: TripBrief = { ...old, ...mergeWish(old, read) };
  const words = CUSTOM_WORDS[a.language];
  const said = a.said === null ? "" : statementsOnly(a.said);
  const lead = [said || (a.saved ? "" : words.opener)];
  if (a.said === null && /[?？؟]/.test(a.message)) { brief.openQuestions = both(brief.openQuestions, [clean(a.message, 300)], 10); lead.push(words.noted); }

  if (old.done) {
    if (JSON.stringify(cleanWish(old)) === JSON.stringify(cleanWish(brief))) return null;
    brief.guide = null;
    return { text: [...lead, words.updated].filter(Boolean).join("\n\n"), brief, team: `the client changed their custom trip: ${briefTitle(brief)}` };
  }

  const times = (k: QuestionKey) => brief.asked[k] ?? 0;
  // "That is all" can only follow a question: the small model set it on a first message that had just described the trip (seen in tests, 2026-12-30).
  const finished = isRecord(a.read) && a.read.finished === true && a.saved !== null;
  const next = finished ? [] : missing(brief, c).filter((k) => times(k) < 2).slice(0, 2);
  const questions = next.map((k) => words.ask[k]);
  if (!finished && !next.length && brief.extraTurns < 2) {
    // An agency's own question goes out as written, so only in the language it was written in; otherwise the brief says it was not asked.
    const own = c.own.filter((q) => !brief.ownAsked.includes(q) && guessLanguage(q, LANGUAGES) === a.language).slice(0, 2);
    const extra = EXTRA.filter((k) => asksIt(c, k) && !answered(brief, k) && !times(k)).slice(0, 2 - own.length);
    brief.ownAsked = [...brief.ownAsked, ...own];
    next.push(...extra);
    questions.push(...own, ...extra.map((k) => words.ask[k]));
    if (questions.length) brief.extraTurns += 1;
  }
  brief.asked = { ...brief.asked, ...Object.fromEntries(next.map((k) => [k, times(k) + 1])) };
  if (questions.length) return { text: [...lead, questions.join("\n")].filter(Boolean).join("\n\n"), brief, team: null };

  brief.done = true;
  brief.guide = guidePrice(c, brief);
  const total = budgetTotal(brief, a.currency);
  const m = (n: number) => formatMoney(n, a.currency);
  const recap = [
    brief.nights && `- ${words.label.nights}: ${brief.nights}`, brief.adults && `- ${words.label.adults}: ${brief.adults}`, brief.childAges.length && `- ${words.label.childAges}: ${brief.childAges.join(", ")}`,
    brief.budget && `- ${brief.budgetPer === "person" ? words.label.budgetPerson : words.label.budget}: ${budgetText(brief, a.currency)}`,
  ].filter(Boolean).join("\n");
  const price = brief.guide ? [fill(words.guide, { low: m(brief.guide.low), high: m(brief.guide.high) }), c.flightsIncluded ? "" : words.noFlights, total !== null && total < brief.guide.low ? words.overBudget : ""].filter(Boolean).join(" ") : "";
  const fee = c.fee.amount && c.fee.tell ? fill(c.fee.per === "person" ? words.feePerson : words.feeTrip, { amount: m(c.fee.amount) }) : "";
  // What the model said is only worth keeping here when it answers something: the lines below repeat the rest.
  const answers = /[?？؟]/.test(a.message) ? lead : lead.slice(1);
  return { text: [...answers, fill(words.close, { when: words.within[c.replyWithin] }), recap, price, fee].filter(Boolean).join("\n\n"), brief, team: `a custom trip is ready for you to plan: ${briefTitle(brief)}` };
}
