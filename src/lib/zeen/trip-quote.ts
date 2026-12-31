/* The travel price calculator. The model only reads what the customer asked for (who is travelling, which trip, when, which
   extras); every price, sum, deposit and balance is worked out here from the agency's own trips and packages. The rule is
   strict: anything missing is asked for, and anything the agency has not priced clearly goes to the team. It never guesses.
   Pure; the loading is in agent-travel.ts. */

import { plainThousands, toAsciiDigits } from "@/lib/whatsapp-umrah/agent/digits";
import type { GuardFailure, Language, TripQuoteRequest } from "@/lib/whatsapp-umrah/agent/types";
import { formatMoney, type Currency } from "./kb/money";
import { whoText, type PackageFields } from "./kb/package";
import { fromPrice, parseDay, type TripFields } from "./kb/trip";
import { ENGLISH, englishMonths, MONTH_NAMES, pricePackage, seasonFor } from "./quote";

export type PricedTrip = { id: string; fields: TripFields };
export type PricedPackage = { id: string; fields: PackageFields };

export type QuoteOutcome =
  | { kind: "none" }
  | { kind: "ask"; title: string; need: string }
  | { kind: "team"; title: string; why: string }
  | { kind: "ok"; title: string; source: { id: string; kind: "TRIP" | "GROUP_PACKAGE"; title: string }; travellers: number; total: number; lines: string[] };

const MAX_PEOPLE = 100;

// "&" is punctuation here, so the word "and" goes too: "Dubai and Maldives" is "Dubai & Maldives".
const plain = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").replace(/\band\b ?/g, "").trim();

/** The one entry a name points at: the exact name, else the only one that contains it or is contained in it (whole words). */
export function byName<T>(wanted: string | null | undefined, list: T[], name: (x: T) => string): T | null {
  const w = plain(wanted ?? "");
  if (w.length < 3) return null;
  const exact = list.filter((x) => plain(name(x)) === w);
  if (exact.length === 1) return exact[0]!;
  const within = (a: string, b: string) => ` ${a} `.includes(` ${b} `);
  const close = list.filter((x) => { const n = plain(name(x)); return n.length >= 3 && (within(n, w) || within(w, n)); });
  return close.length === 1 ? close[0]! : null;
}

/** "2–11", "2 to 11": the ages that pay the child price. */
export function childRange(text: string): { from: number; to: number } | null {
  const m = toAsciiDigits(text).match(/^\D*(\d{1,2})\D+(\d{1,2})\D*$/);
  const from = Number(m?.[1]);
  const to = Number(m?.[2]);
  return m && from <= to && to < 26 ? { from, to } : null;
}

const count = (v: unknown) => (typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= MAX_PEOPLE ? v : 0);

/** The model's reading of the request, with anything unexpected dropped. */
export function cleanRequest(input: TripQuoteRequest | null | undefined): TripQuoteRequest | null {
  if (!input || typeof input !== "object") return null;
  const text = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim().slice(0, 120) : null);
  return {
    trip: text(input.trip),
    adults: count(input.adults) || null,
    childAges: Array.isArray(input.childAges) ? input.childAges.filter((a): a is number => Number.isInteger(a) && a >= 0 && a <= 25).slice(0, 20) : [],
    childrenWithoutAge: count(input.childrenWithoutAge) || null,
    travelDate: text(typeof input.travelDate === "string" ? englishMonths(input.travelDate) : null),
    room: text(input.room),
    extras: Array.isArray(input.extras) ? input.extras.map(text).filter((x): x is string => !!x).slice(0, 10) : [],
  };
}

/** Whether a date text falls in a season. A season with no dates written covers any date. */
export const covers = (seasonDates: string, travelDate: string) => !seasonDates.trim() || seasonFor([{ dates: seasonDates }, { dates: "" }], travelDate) === 0;

/** "1 Jan – 31 Dec": a season for the whole year, so the date can't change the price. */
const wholeYear = (dates: string) => /^\s*1\s+jan[a-z]*(?:\s+\d{4})?\s*[–—-]\s*31\s+dec[a-z]*(?:\s+\d{4})?\s*$/i.test(dates);

const hasDay = (travelDate: string) => /\d{1,2}\s*(?:[–-]\s*\d{1,2}\s+)?[a-z]{3}/i.test(travelDate) || !!parseDay(travelDate);

/** "14 Jun 2027" and "14 June" are the same day. */
const dayOf = (text: string) => text.trim().toLowerCase().match(/(\d{1,2})\s+([a-z]{3})/)?.slice(1).join(" ") ?? null;

/** The trip's own reasons for a person to take over, which apply to the trip and to any package built on it. */
function tripStops(t: TripFields, travellers: number, payers: number, date: string | null | undefined): string | null {
  if (t.handoffAll) return `every ${t.name} enquiry is set to go to your team`;
  if (t.askTeamGroups && travellers >= 8) return `groups of 8 or more on ${t.name} are set to go to your team`;
  if (date && t.departureMode === "fixed") {
    const flights = t.departures.filter((d) => dayOf(d.date) && dayOf(d.date) === dayOf(date));
    if (flights.length && flights.every((d) => d.seats !== null && d.seats < payers)) return `the ${date} departure of ${t.name} doesn't have ${payers} seats left`;
  }
  return null;
}

/** Whether a package can be travelled on that date. Without a date there is nothing to rule it out yet. */
function packageRuns(p: PackageFields, date: string | null | undefined): boolean {
  if (!date) return true;
  if (p.dateMode === "specific") return !p.dates.length || p.dates.some((d) => dayOf(d) !== null && dayOf(d) === dayOf(date));
  return covers(p.travelWindow, date);
}

const expired = (p: PackageFields) => !!p.validUntil && Date.parse(p.validUntil) < Date.now() - 86_400_000;

export function quoteTrip(raw: TripQuoteRequest | null | undefined, trips: PricedTrip[], packages: PricedPackage[], currency: Currency): QuoteOutcome {
  const r = cleanRequest(raw);
  if (!r?.trip) return { kind: "none" };
  const named = byName(r.trip, packages, (p) => p.fields.name);
  const trip = named ? (trips.find((t) => t.id === named.fields.tripRef) ?? null) : byName(r.trip, trips, (t) => t.fields.name);
  if (!named && !trip) return { kind: "none" };
  const title = named?.fields.name ?? trip!.fields.name;
  const ask = (need: string): QuoteOutcome => ({ kind: "ask", title, need });
  const team = (why: string): QuoteOutcome => ({ kind: "team", title, why });

  if (r.childrenWithoutAge) return ask("the age of each child");
  if (!r.adults) return ask("how many adults are travelling");
  const range = childRange((named?.fields.childAges || trip?.fields.childAges) ?? "");
  const ages = r.childAges ?? [];
  if (ages.length && !range) return team(`${title} has no clear child age range`);
  // Under the child range is an infant, above it pays as an adult.
  const infants = ages.filter((a) => a < (range?.from ?? 0)).length;
  const children = ages.filter((a) => range && a >= range.from && a <= range.to).length;
  const adults = r.adults + ages.length - infants - children;
  const group = { adults, children, infants };
  const payers = adults + children;
  const who = ages.length ? `${whoText(group)} (children's ages: ${ages.join(", ")})` : whoText(group);
  const money = (n: number) => formatMoney(n, currency);
  const extrasAsked = r.extras ?? [];

  // A package priced for exactly this group comes first: one price for everyone.
  const forGroup = (p: PricedPackage) => p.fields.adults === adults && p.fields.children === children && p.fields.infants === infants;
  const matching = named ? [named] : packages.filter((p) => p.fields.tripRef === trip!.id && forGroup(p) && packageRuns(p.fields, r.travelDate) && !expired(p.fields));
  const stop = trip ? tripStops(trip.fields, payers + infants, payers, r.travelDate) : null;
  if (stop) return team(stop);
  if (matching.length === 1 && (named || (!extrasAsked.length && !r.room))) {
    const p = matching[0]!;
    const priced = pricePackage(p.fields, group);
    if (priced.total === null || priced.note) return team(priced.note ?? `${p.fields.name} has no price for this group`);
    if (extrasAsked.length || r.room) return team(`extras or a room change on the ${p.fields.name} package`);
    if (expired(p.fields)) return team(`the ${p.fields.name} price has passed its valid-until date`);
    if (!packageRuns(p.fields, r.travelDate)) return team(`${p.fields.name} doesn't run on ${r.travelDate}`);
    const lines = [`${p.fields.name}, one price for the whole group of ${who}: ${money(priced.total)}`, `Total: ${money(priced.total)}`];
    if (priced.deposit !== null && priced.deposit > 0 && priced.deposit <= priced.total) lines.push(`Deposit for the group: ${money(priced.deposit)}`, `Balance after the deposit: ${money(priced.total - priced.deposit)} (due ${p.fields.balanceDue.toLowerCase()})`);
    if (p.fields.dateMode === "window" && p.fields.travelWindow) lines.push(`For travel: ${p.fields.travelWindow}`);
    // The package comes first, but the customer who asked about the trip also hears what it costs on its own.
    const alone = !named && trip ? quoteTrip(raw, trips, [], currency) : null;
    if (alone?.kind === "ok") lines.push(`Without the package, ${trip!.fields.name} on its own for the same people: ${money(alone.total)} in total`);
    return { kind: "ok", title: p.fields.name, source: { id: p.id, kind: "GROUP_PACKAGE", title: p.fields.name }, travellers: payers + infants, total: priced.total, lines };
  }
  if (!trip) return team(`${title} could not be priced for this group`);

  const t = trip.fields;
  if (t.priceBasis !== "Per person, twin share" && t.priceBasis !== "Per person, any room") return team(`${t.name} is priced "${t.priceBasis}", which needs working out by hand`);
  if (t.minTravellers !== null && payers < t.minTravellers) return team(`${t.name} needs at least ${t.minTravellers} travellers`);
  if (t.maxTravellers !== null && payers > t.maxTravellers) return team(`${t.name} takes at most ${t.maxTravellers} travellers`);
  const sharing = t.priceBasis === "Per person, twin share";
  if (sharing && !children && adults > 1 && adults % 2 === 1) return team(`${adults} adults on a twin-share price: the rooms need confirming`);

  const date = r.travelDate;
  const seasons = t.seasons.filter((s) => s.name || s.dates || s.adult !== null);
  let index: number | null = null;
  if (seasons.length === 1) {
    if (seasons[0]!.dates.trim() && !wholeYear(seasons[0]!.dates) && !date) return ask("the travel date");
    if (date && !covers(seasons[0]!.dates, date)) return hasDay(date) ? team(`${date} is outside the dates priced for ${t.name}`) : ask("the exact travel date");
    index = 0;
  } else if (seasons.length > 1) {
    if (!date) return ask("the travel date");
    index = seasonFor(seasons, date);
    if (index === null) return hasDay(date) ? team(`no single season of ${t.name} matches ${date}`) : ask("the exact travel date");
  }
  const season = index === null ? null : seasons[index]!;
  if (!season || season.adult === null) return team(`${t.name} has no price for that date`);

  const lines: string[] = [`${t.name}${season.name ? `, ${season.name} season` : ""}${season.dates ? ` (${season.dates})` : ""}, for ${who}`];
  let total = 0;
  const add = (label: string, each: number, times: number) => {
    const sum = each * times;
    total += sum;
    lines.push(times === 1 ? `${label}: ${money(sum)}` : `${label}: ${times} x ${money(each)} = ${money(sum)}`);
  };
  add("Adults", season.adult, adults);
  if (children) {
    if (season.child === null) return team(`${t.name} has no child price for that date`);
    add("Children", season.child, children);
  }
  if (infants) {
    if (t.infantPrice === null) return team(`${t.name} has no infant price`);
    add("Infants", t.infantPrice, infants);
  }
  if (sharing && payers === 1) {
    if (season.single === null) return team(`${t.name} has no single supplement for that date`);
    if (season.single > 0) add("Single supplement", season.single, 1);
  }
  if (r.room) {
    const room = byName(r.room, t.rooms.filter((x) => x.name), (x) => x.name);
    if (!room || room.supplement === null) return team(`a room that isn't priced on ${t.name}: "${r.room}"`);
    if (t.handoffSpecialRooms && room.supplement > 0) return team(`room upgrades on ${t.name} are set to go to your team`);
    if (room.sleeps !== null && payers > room.sleeps) return team(`${room.name} sleeps ${room.sleeps}, so the rooms need confirming`);
    if (room.supplement > 0) add(`${room.name} supplement (per person)`, room.supplement, payers);
  }
  const chosen = new Set<string>();
  for (const wanted of extrasAsked) {
    const extra = byName(wanted, t.extras.filter((x) => x.name), (x) => x.name);
    if (!extra || extra.price === null) return team(`an extra that isn't priced on ${t.name}: "${wanted}"`);
    if (chosen.has(extra.name)) continue;
    chosen.add(extra.name);
    if (extra.per === "Person") {
      if (infants) return team(`${extra.name} is priced per person and an infant is travelling`);
      add(extra.name, extra.price, payers);
    } else if (extra.per === "Booking") add(extra.name, extra.price, 1);
    else return team(`${extra.name} is priced per ${extra.per.toLowerCase()}, which needs working out by hand`);
  }
  lines.push(`Total: ${money(total)}`);
  if (t.deposit !== null && t.deposit > 0) {
    const deposit = t.deposit * payers;
    if (deposit <= total) lines.push(`Deposit: ${money(t.deposit)} per person, ${money(deposit)} for ${payers}`, `Balance after the deposit: ${money(total - deposit)} (due ${t.balanceDue.toLowerCase()})`);
  }
  return { kind: "ok", title: t.name, source: { id: trip.id, kind: "TRIP", title: t.name }, travellers: payers + infants, total, lines };
}

/** What the model is told once the calculator has run. */
export function quotePrompt(q: QuoteOutcome): string {
  if (q.kind === "ok") return `EXACT QUOTE FOR THIS CUSTOMER (calculated by the system. Give this total exactly. The only prices you may mention are the ones in these lines. Never change or add up figures. Say it is subject to availability, and who it is priced for${q.source.kind === "GROUP_PACKAGE" ? `. This is a package: call it "${q.title}", and if a price without it is listed, give that too` : ""}):\n${q.lines.map((l) => `- ${l}`).join("\n")}`;
  if (q.kind === "ask") return `NO TOTAL YET for ${q.title}: the system needs ${q.need} before it can calculate. Ask for that in one short question. Do not state or work out any total; you may mention per-person prices exactly as the knowledge base writes them.`;
  return "";
}

/** A package's price is only clear with the package's name. The model sometimes leaves it out (seen in tests, 2026-12-30), so it is put
    on top as a heading, which reads the same in every language. */
export const withPackageName = (reply: string, q: QuoteOutcome) => (q.kind === "ok" && q.source.kind === "GROUP_PACKAGE" && !plain(reply).includes(plain(q.title)) ? `*${q.title}*\n\n${reply}` : reply);

/* ---------- the checks on what the reply says ---------- */

const NUMBER = /\d(?:[\d,]*\d)?(?:\.\d+)?/g;
const SYMBOL = "(?:[£$€]|(?:AED|SAR|SEK|ZAR|TND|GBP|USD|EUR)(?![a-z]))";
const WORD = "(?:pounds?|dollars?|euros?|libras?|pfund|sterline|dirhams?|riyals?|kr(?:onor)?|GBP|USD|EUR|AED|SAR|SEK|ZAR|TND|درهم|ريال)(?![a-z])";
const PRICE = new RegExp(`${SYMBOL}\\s?\\*?(\\d(?:[\\d,]*\\d)?(?:\\.\\d+)?)|(\\d(?:[\\d,]*\\d)?(?:\\.\\d+)?)\\*?\\s?(?:[£€$]|${WORD})`, "gi");

const bare = (n: string) => n.replace(/,/g, "").replace(/\.0+$/, "");
const numbersIn = (text: string) => (toAsciiDigits(text).match(NUMBER) ?? []).map(bare);
export const pricesIn = (text: string) => [...toAsciiDigits(text).matchAll(PRICE)].map((m) => bare(m[1] ?? m[2]!));

/** Every price in a travel reply (and any other number of 100 or more, so a sum without a currency sign is caught too) must
    be written in the text the reply was built from: the knowledge base, the system's own quote lines or the chat so far.
    A figure the model worked out for itself is in none of those. */
export function writtenFiguresCheck(reply: string, sources: string[], now = new Date()): GuardFailure | null {
  const written = new Set([...sources.flatMap(numbersIn), String(now.getFullYear()), String(now.getFullYear() + 1)]);
  const said = [...pricesIn(reply), ...numbersIn(reply).filter((n) => Number(n) >= 100)];
  const invented = [...new Set(said.filter((n) => !written.has(n)))];
  return invented.length ? { guard: "calculated_by_ai", detail: `reply states figure(s) that are not written in the knowledge base or calculated by the system: ${invented.join(", ")}. Never add up or work out prices` } : null;
}

/* A price word and a head count, in Zeen's ten languages. Only used to notice that the model skipped the calculator. */
const ASKS_PRICE = /how much|price|cost|total|quote|combien|prix|co[uû]te|tarif|cu[aá]nto|precio|cuesta|kostet|kosten|preis|quanto|costa|prezzo|custa|pre[cç]o|ka[cç] |fiyat|ne kadar|kostar|priset|pris (?:för|på)|vad blir|كم|سعر|تكلف|قیمت|کتن/i;
const HEAD_COUNT = /(?<![\d£$€.,])\d{1,2}\s*(?:adults?|people|persons?|pax|travell?ers|of us|adultes?|personnes|adultos?|personas?|erwachsene[nr]?|personen|adulti|persone|adultos|pessoas|personer|vuxn(?:a|en)|resenärer|yeti[sş]kin|ki[sş]i|بالغ|أشخاص|شخص|افراد|بڑ|لوگ)|(?:for|pour|para|für|per|för) (?:[2-9]|1\d)(?![\d.,:]| ?(?:nights?|days?|weeks?))/i;
const DEPOSIT = /deposit|acompte|arrhes|d[ée]p[ôo]t|dep[óo]sito|\bse[ñn]al\b|anticipo|acconto|caparra|sinal|anzahlung|kapora|depozito|ön ödeme|handpenning|anmälningsavgift|عربون|مقدم|إيداع|وديعة|ایڈوانس|ڈپازٹ|بیعانہ|پیشگی/iu;
// "How much is the deposit for 2 adults?" asks for the deposit, not for the trip's price; "How much is Bali, and what's the deposit?" asks for both.
const PRICE_OF_DEPOSIT = new RegExp(`(?:${ASKS_PRICE.source})(?:\\s+(?!(?:and|et|y|e|und|och|ve)\\s)[^\\s,;&]+){0,3}?\\s+\\S*?(?:${DEPOSIT.source})`, "giu");
const asksPrice = (message: string) => ASKS_PRICE.test(message.replace(PRICE_OF_DEPOSIT, " "));

/** The customer asked what it costs for a stated number of travellers. */
export const asksGroupPrice = (message: string) => asksPrice(message) && HEAD_COUNT.test(message);

/* ---------- the right season's price ---------- */


/** The one month a customer's message names, in English and with its day if written ("14 June"); null for none or several. */
export function monthAsked(message: string): string | null {
  const found = new Map<number, string>();
  for (const m of toAsciiDigits(message).toLowerCase().matchAll(/(?:(\d{1,2})(?:st|nd|rd|th|er|:?e|[.º])?\s+(?:of |de |d['’])?|(\p{L}+)\s+)?(?<!\p{L})(\p{L}+)/gu)) {
    // The word before is read with it, so it may be a month itself ("March please").
    for (const word of [m[2], m[3]!]) {
      const month = MONTH_NAMES.get(word ?? "");
      if (month === undefined) continue;
      if (word === "may" && !m[1] && !/^(?:in|for|of|during|early|mid|late|next|this)$/.test(m[2] ?? "")) continue; // "may I ask"
      found.set(month, m[1] && word === m[3] ? `${m[1]} ${ENGLISH[month]}` : ENGLISH[month]!);
    }
  }
  return found.size === 1 ? [...found.values()][0]! : null;
}

/** The model's request with a date or a head count it left empty filled in from the chat, so nobody is asked twice. Adults
    are only filled when neither the model nor the message mentions a child. */
export function fillRequest(r: TripQuoteRequest | null | undefined, date: string | null, group: { adults: number; children: number; infants: number } | null): TripQuoteRequest | null | undefined {
  if (!r?.trip) return r;
  const adultsOnly = !!group && !group.children && !group.infants && !r.childAges?.length && !r.childrenWithoutAge;
  return { ...r, travelDate: r.travelDate || date, adults: r.adults || (adultsOnly ? group.adults : null) };
}

/** The trips (or packages) a text names in full. */
export const tripsNamed = <T extends { fields: { name: string } }>(text: string, trips: T[]) => trips.filter((t) => { const n = plain(t.fields.name); return n.length >= 3 && ` ${plain(text)} `.includes(` ${n} `); });

/** "in the low season", "in winter": a line that says which of the trip's seasons it means.
    ponytail: only read in English. */
const namesSeason = (line: string, season: { name: string }) => { const n = plain(season.name); return !!n && new RegExp(`(?<!\\p{L})(?:${n} season|in (?:the )?${n}(?!\\p{L}))`, "u").test(plain(line)); };

/** A customer who asked a price and then sends the date or the head count on its own ("In March, 2 adults") is still asking
    for it. Gives the trip being talked about, or null when that isn't certain (seen with the real model, 2026-12-24). */
export function priceFollowUp(message: string, history: string, trips: PricedTrip[]): string | null {
  const before = history.split("\n").filter((l) => l.startsWith("Customer:")).slice(-3).join("\n");
  if (!HEAD_COUNT.test(message) && !monthAsked(message)) return null;
  if (!ASKS_PRICE.test(`${before}\n${message}`) || !HEAD_COUNT.test(`${before}\n${message}`)) return null;
  const named = tripsNamed(`${history}\n${message}`, trips);
  return named.length === 1 ? named[0]!.fields.name : null;
}

/** A trip's price must be the one for the customer's date, and for the season the reply says it is. Every season's price is
    written in the knowledge base, so writtenFiguresCheck lets the wrong one through ("£849 in March", the summer price).
    A reply that also gives the right season's adult price is comparing the two, which is fine.
    ponytail: the season label is only read in English ("winter season", "in winter"); the date check works in every language. */
export function seasonPriceCheck(reply: string, trips: PricedTrip[], a: { date: string | null; history: string; asked?: string | null; customerMessage: string }): GuardFailure | null {
  const inReply = tripsNamed(reply, trips);
  const inChat = tripsNamed(a.history, trips);
  const about = byName(a.asked, trips, (t) => t.fields.name) ?? (inChat.length === 1 ? inChat[0]! : null);
  const lines = reply.split("\n");
  for (const { fields: t } of inReply.length ? inReply : about ? [about] : []) {
    if (t.seasons.length < 2) continue;
    const texts = inReply.length > 1 ? lines.filter((l) => tripsNamed(l, trips).some((x) => x.fields === t)) : [reply];
    const fixed = [t.deposit, t.infantPrice, ...t.rooms.map((r) => r.supplement), ...t.extras.map((e) => e.price)].map(String);
    const wrong = (text: string, index: number) => {
      const own = t.seasons[index]!;
      const right = new Set([own.adult, own.child, own.single].map(String).concat(fixed, pricesIn(a.customerMessage)));
      const others = t.seasons.filter((s) => s !== own);
      const said = pricesIn(text);
      const comparing = said.includes(String(own.adult)) && others.some((s) => s.adult !== own.adult && said.includes(String(s.adult)));
      return comparing ? [] : said.filter((n) => !right.has(n) && others.some((s) => [s.adult, s.child, s.single].map(String).includes(n)));
    };
    const fail = (index: number, bad: string[], when: string): GuardFailure => {
      const s = t.seasons[index]!;
      return { guard: "wrong_season_price", detail: `${bad.join(", ")} is another season's price for ${t.name}. For ${when} (${s.name || "season"}, ${s.dates}) it is ${s.adult} per adult${s.child !== null ? ` and ${s.child} per child` : ""}. Give that price` };
    };
    const byDate = a.date ? seasonFor(t.seasons, a.date) : null;
    if (byDate !== null) for (const text of texts) { const bad = wrong(text, byDate); if (bad.length) return fail(byDate, bad, a.date!); }
    for (const line of texts.flatMap((x) => x.split("\n"))) {
      const labels = t.seasons.flatMap((s, i) => (namesSeason(line, s) ? [i] : []));
      const bad = labels.length === 1 ? wrong(line, labels[0]!) : [];
      if (bad.length) return fail(labels[0]!, bad, `the ${t.seasons[labels[0]!]!.name} season`);
    }
  }
  return null;
}

/* ---------- "from", while there is no date ---------- */

const FROM: Record<Language, string> = { en: "from", fr: "à partir de", es: "desde", ar: "ابتداءً من", de: "ab", it: "a partire da", pt: "a partir de", tr: "en az", sv: "från", ur: "کم از کم" };
// "for £1,090" becomes "from £1,090", not "for from £1,090".
const INSTEAD_OF: Partial<Record<Language, RegExp>> = { en: /(?<!\p{L})(?:for|at|of) $/iu, fr: /(?<!\p{L})(?:de|à|pour) $/iu, es: /(?<!\p{L})(?:de|a|por) $/iu, de: /(?<!\p{L})(?:für|von|bei|zu) $/iu, it: /(?<!\p{L})(?:di|a|per) $/iu, pt: /(?<!\p{L})(?:de|a|por) $/iu, sv: /(?<!\p{L})(?:för|på) $/iu };
// The reply says it already, before the price or, in Turkish and Urdu, after it.
const SAYS_FROM = /(?<!\p{L})(?:(?:(?:from|starting|lowest) price(?: is| of)?|from|start(?:s|ing)?(?: at)?|as low as|at least|à partir de|dès|desde|a partir d[ea]|ab|da|från|en az|en düşük|başlangıç(?: fiyatı)?|من|کم از کم)(?: (?:just|only|seulement|sólo|solo|nur|appena|apenas|só|endast|bara|sadece|فقط|صرف))?)[\s:]*$/iu;
const SAYS_FROM_AFTER = /^\*?\s*(?:['’]?[dt][ae]n(?!\p{L})|سے|and up|or more)/iu;

// The customer's own budget is not a price of ours.
const BUDGET = /budget|presupuesto|orçamento|bütçe|ميزاني|بجٹ/iu;

/** A trip with several seasons has no single price until the date is known, so its lowest one is a "from" price. The model
    gave "Bali Escape, £1,090 per person" for a trip that costs £1,190 in June (2026-12-25). The word is put in here, in the
    reply's language, because sending the draft back over one word could end with the customer getting no answer at all. */
export function withFrom(reply: string, trips: PricedTrip[], packages: PricedPackage[], a: { date: string | null; history: string; asked?: string | null; language: Language }): string {
  const lines = reply.split("\n");
  // The trip a line is about: the one it names, else the one named above it, else the one being talked about.
  const inReply = tripsNamed(reply, trips);
  const inChat = tripsNamed(a.history, trips);
  const asked = byName(a.asked, trips, (t) => t.fields.name);
  // Nothing names it ("El precio por persona es £849"): the one trip that starts at a price in the reply, if no other trip or package has that price.
  const byPrice = () => {
    const said = pricesIn(plainThousands(reply, a.language));
    const has = [...trips.map((t) => t.fields.seasons.flatMap((s) => [s.adult, s.child])), ...packages.map((p) => [p.fields.total])].map((x) => x.map(String));
    return trips.filter((t) => { const n = String(fromPrice(t.fields)); return said.includes(n) && has.filter((x) => x.includes(n)).length === 1; });
  };
  const only = inReply.length || asked || inChat.length ? [] : byPrice();
  let about: (PricedTrip | PricedPackage)[] = inReply.length === 1 ? inReply : asked ? [asked] : inChat.length === 1 ? inChat : only.length === 1 ? only : [];
  const of = lines.map((line) => { const here = tripsNamed(line, [...trips, ...packages]); return (about = here.length ? here : about); });

  for (const trip of trips) {
    const t = trip.fields;
    const adult = [...new Set(t.seasons.map((s) => s.adult).filter((n): n is number => n !== null))];
    if (adult.length < 2 || (a.date && seasonFor(t.seasons, a.date) !== null)) continue;
    const own = lines.flatMap((_, i) => (of[i]!.includes(trip) ? [i] : []));
    const starts = [Math.min(...adult), fromPrice(t)].map(String);
    const said = pricesIn(own.map((i) => plainThousands(lines[i]!, a.language)).join("\n"));
    if (new Set(said.filter((n) => adult.map(String).includes(n))).size !== 1) continue; // none of its prices, or it compares its seasons
    for (const i of own) {
      const line = lines[i]!;
      if (t.seasons.some((s) => namesSeason(line, s))) continue;
      const price = [...toAsciiDigits(line).matchAll(PRICE)].find((m) => starts.includes(bare(plainThousands(m[1] ?? m[2]!, a.language))) && !BUDGET.test(line.slice(Math.max(0, m.index - 25), m.index + m[0].length + 12)));
      if (!price) continue;
      const star = line[price.index - 1] === "*" ? 1 : 0;
      const before = line.slice(0, price.index - star);
      if (!SAYS_FROM.test(before) && !SAYS_FROM_AFTER.test(line.slice(price.index + price[0].length))) {
        const word = /^[\s•-]*$|[.!?] $/.test(before) ? FROM[a.language].replace(/^./u, (c) => c.toUpperCase()) : FROM[a.language];
        lines[i] = `${before.replace(INSTEAD_OF[a.language] ?? /$^/, "")}${word} ${line.slice(price.index - star)}`;
      }
      break; // once is enough
    }
  }
  return lines.join("\n");
}

/* ---------- the trip's own deposit ---------- */

// Words in a trip's name that don't tell which trip a customer means: "do I pay this week?" is not the Ski Week, and the
// Italian "quanto costa" is not Costa Rica.
const VAGUE = /^(?:this|that|with|from|your|what|when|week|weekend|nights?|days?|trips?|tours?|holidays?|travel|packages?|family|group|city|summer|winter|deposit|people|adults?|child(?:ren)?|three|four|five|seven|first|last|next|best|full|half|costa)$/;
const SHORT_PLACE = /^(?:ski|goa|rio|fez|uae|usa)$/;

type Chat = { history: string; customerMessage: string };
type OwnDeposit = { trip: string; per: string; place: string; prices: (number | null)[]; fields: { name: string; deposit: number | null; balanceDue: string } };
const withDeposits = (trips: PricedTrip[], packages: PricedPackage[]): OwnDeposit[] => [
  ...trips.map((t) => ({ trip: t.id, per: "per person", place: t.fields.destination, prices: t.fields.seasons.flatMap((s) => [s.adult, s.child]), fields: t.fields })),
  ...packages.map((p) => ({ trip: p.fields.tripRef ?? p.id, per: "for the group", place: "", prices: [p.fields.total], fields: p.fields })),
];

/** The trips a text is about: named in full, else the one trip (with its packages) that has the words used: "the Maldives". */
function tripsMeant(text: string, all: OwnDeposit[]): OwnDeposit[] {
  const full = tripsNamed(text, all);
  if (full.length) return full;
  const said = new Set(plain(text).split(" ").filter((w) => (w.length > 3 ? !VAGUE.test(w) : SHORT_PLACE.test(w))));
  const hits = all.map((x) => ({ x, n: new Set(plain(`${x.fields.name} ${x.place}`).split(" ").filter((w) => said.has(w))).size }));
  const most = Math.max(0, ...hits.map((h) => h.n));
  const best = most ? hits.filter((h) => h.n === most).map((h) => h.x) : [];
  return new Set(best.map((x) => x.trip)).size === 1 ? best : [];
}

/** What this message is about, else the last thing the customer and Zeen were on. Empty when one of them states no deposit of
    its own: the agency's general rule may be meant for it.
    ponytail: a trip known only by another name or alphabet isn't recognised, and the prompt's rule 9 is all there is. */
const ownDeposits = (about: OwnDeposit[]) => (about.every((x) => x.fields.deposit) ? about : []);
const depositsInChat = (all: OwnDeposit[], a: Chat) => ownDeposits([a.customerMessage, ...a.history.split(/\n(?=(?:Customer|AI): )/).reverse()].map((t) => tripsMeant(t, all)).find((x) => x.length) ?? []);

/** Asked about a deposit, the model is told whose deposit it is before it answers. With only the knowledge base in front of
    it, it gave the general FAQ's £200 for a trip whose own £500 it had given one message before (2026-12-25). "" when no trip
    is meant, or it states none: the agency's general answer is the right one. */
export function depositPrompt(trips: PricedTrip[], packages: PricedPackage[], currency: Currency, a: Chat): string {
  const about = DEPOSIT.test(a.customerMessage) ? depositsInChat(withDeposits(trips, packages), a) : [];
  return about.length ? `THE DEPOSIT THEY ARE ASKING ABOUT (answer for ${about.length > 1 ? "these" : "this one"} only, list no other trip): ${about.map((x) => `${x.fields.name}: ${formatMoney(x.fields.deposit!, currency)} ${x.per}, balance due ${x.fields.balanceDue.toLowerCase()}`).join("; ")}.` : "";
}

/** The knowledge base as the model sees it then: the general answers without their deposit amounts. An FAQ is stored with
    "give this word for word", and told not to, two models still did (2026-12-25). They can't copy what they don't see. */
export function withoutGeneralDeposit<T extends { documentId: string; content: string }>(chunks: T[], own: { id: string }[]): T[] {
  const ids = new Set(own.map((x) => x.id));
  return chunks.map((c) => (ids.has(c.documentId) ? c : { ...c, content: c.content.split(/(?<=[.!?؟۔]\s|\n)/).filter((s) => !(DEPOSIT.test(s) && pricesIn(s).length)).join("") }));
}

/** And checked afterwards: a reply that states a deposit for a trip with its own must give that one. The general rule is in
    the knowledge base too, so writtenFiguresCheck lets it through. Which trip: the one named in that sentence, else in the
    reply, else in the chat. */
export function depositCheck(reply: string, trips: PricedTrip[], packages: PricedPackage[], a: Chat): GuardFailure | null {
  const all = withDeposits(trips, packages);
  const inReply = tripsNamed(reply, all);
  for (const part of reply.split(/\n|(?<=[.!?؟۔])\s+/)) {
    const said = DEPOSIT.test(part) ? pricesIn(part) : [];
    if (!said.length) continue;
    const here = tripsNamed(part, all);
    const about = here.length ? ownDeposits(here) : inReply.length ? ownDeposits(inReply) : depositsInChat(all, a);
    if (!about.length || about.some((x) => said.includes(String(x.fields.deposit)))) continue;
    // "£3,450 per person, and a deposit holds your place" gives the price, not a deposit.
    const wrong = said.filter((n) => !about.some((x) => x.prices.includes(Number(n))));
    if (wrong.length) return { guard: "wrong_deposit", detail: `${wrong.join(", ")} is not the deposit of ${about.map((x) => `${x.fields.name}, which has its own: ${x.fields.deposit} ${x.per}`).join("; ")}. Give that deposit, never the general rule, and don't multiply it` };
  }
  return null;
}

/** When the system has calculated a quote, the reply must give that total and no price from outside the quote. When it
    still needs a detail, the reply must ask for it: one that only lists per-person prices leaves the customer with no total
    and no question (seen live, 2026-11-30: "the total would be the sum of those amounts"). */
export function exactQuoteCheck(reply: string, q: QuoteOutcome, customerMessage = ""): GuardFailure | null {
  if (q.kind === "ask") return /[?؟？]/.test(reply) ? null : { guard: "quote_question_missing", detail: `reply must ask the customer for ${q.need}, because the total can't be worked out without it` };
  if (q.kind !== "ok") return null;
  const said = pricesIn(reply);
  // Asked only for the deposit, the calculated deposit is a full answer (a right "£500 per person" was handed to the team, 2026-12-25).
  const deposit = DEPOSIT.test(customerMessage) && !asksPrice(customerMessage) ? pricesIn(q.lines.find((l) => l.startsWith("Deposit")) ?? "") : [];
  if (!numbersIn(reply).includes(String(q.total)) && !deposit.some((n) => said.includes(n))) return { guard: "quote_missing", detail: `reply must give the calculated total, ${q.total}` };
  const allowed = new Set([...q.lines.flatMap(numbersIn), ...pricesIn(customerMessage)]);
  const other = [...new Set(said.filter((n) => !allowed.has(n)))];
  return other.length ? { guard: "quote_mismatch", detail: `reply mentions price(s) that are not part of this customer's quote: ${other.join(", ")}` } : null;
}
