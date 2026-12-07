/* A Zeen travel trip: the form values (kept as JSON so the owner can edit them again), the text the agent reads, and the
   small summaries the dashboard shows. The agent's grounding check only lets a reply state numbers that appear in the text
   it retrieved, so everything it may quote (prices, nights, dates, seats) is written out explicitly in tripToText. */

import { formatMoney, parseCount, parseMoney, type Currency } from "./money";
import { clampList, clean, cleanBool, cleanList, cleanNum, cleanOne, isRecord } from "./clean";

export const TRIP_TYPES = ["Beach", "City break", "Tour", "Cruise", "Ski", "Family", "Honeymoon", "Adventure", "Umrah & Hajj", "Luxury"] as const;
export const AIRPORTS = ["London Heathrow", "London Gatwick", "Manchester", "Birmingham", "Bristol", "Glasgow"] as const;
export const ACCOMMODATION = ["Hotel", "Resort", "Villa", "Apartment", "Chalet", "Cruise cabin", "Mixed"] as const;
export const BOARDS = ["Room only", "Breakfast", "Half board", "Full board", "All inclusive"] as const;
export const DURATION_STYLES = ["nights_days", "nights", "days"] as const;
export const PRICE_BASES = ["Per person, twin share", "Per person, any room", "Per room", "Per group"] as const;
export const BALANCE_DUE = ["At booking", "4 weeks before", "6 weeks before", "8 weeks before", "10 weeks before", "12 weeks before"] as const;
export const FROM_PRICE_AS = ["Lowest season", "Highest season", "Next departure"] as const;
export const BOOK_AT_LEAST = ["No minimum", "3 days before", "7 days before", "14 days before", "21 days before", "28 days before"] as const;
export const EXTRA_PER = ["Person", "Booking", "Room", "Night"] as const;
export const DEPARTURE_MODES = ["fixed", "any", "request"] as const;
export const DEFAULT_INCLUDED = ["Return flights", "Airport transfers", "Hotel", "Breakfast", "Travel insurance", "Excursions", "Visa", "Tourist tax", "Lunch & dinner"] as const;
/** Seats at or under this show "Few left". */
export const FEW_LEFT_SEATS = 3;

export type IncludedState = "included" | "excluded" | "unset";
export type DurationStyle = (typeof DURATION_STYLES)[number];
export type DepartureMode = (typeof DEPARTURE_MODES)[number];

export type TripHotel = { name: string; stars: number | null; board: string; nights: number | null };
export type TripRoom = { name: string; /** 0 = included in the price; null = not set */ supplement: number | null; sleeps: number | null };
export type TripDay = { days: string; text: string };
export type TripSeason = { name: string; dates: string; adult: number | null; child: number | null; single: number | null };
export type TripDeparture = { date: string; from: string; seats: number | null };
export type TripIncluded = { label: string; state: IncludedState };
export type TripExtra = { name: string; price: number | null; per: string };

export type TripFields = {
  name: string;
  destination: string;
  types: string[];
  description: string;
  /** A small picture as a data URL (shown in the dashboard only), or null. */
  cover: string | null;
  nights: number | null;
  durationStyle: DurationStyle;
  accommodation: string;
  hotels: TripHotel[];
  rooms: TripRoom[];
  itinerary: TripDay[];
  priceBasis: string;
  childAges: string;
  infantPrice: number | null;
  seasons: TripSeason[];
  deposit: number | null;
  balanceDue: string;
  fromPriceAs: string;
  includesFlights: boolean;
  askTeamGroups: boolean;
  airports: string[];
  airline: string;
  baggage: string;
  departureMode: DepartureMode;
  departures: TripDeparture[];
  included: TripIncluded[];
  extras: TripExtra[];
  minTravellers: number | null;
  maxTravellers: number | null;
  bookAtLeast: string;
  /** Ids of an FAQ and an info card to follow for cancellation and visas, or null. */
  cancellationRef: string | null;
  visaRef: string | null;
  notes: string;
  handoffSpecialRooms: boolean;
  handoffAll: boolean;
};

export const emptyTrip = (): TripFields => ({
  name: "",
  destination: "",
  types: [],
  description: "",
  cover: null,
  nights: null,
  durationStyle: "nights_days",
  accommodation: "Hotel",
  hotels: [{ name: "", stars: null, board: "Breakfast", nights: null }],
  rooms: [],
  itinerary: [],
  priceBasis: "Per person, twin share",
  childAges: "2–11",
  infantPrice: null,
  seasons: [{ name: "", dates: "", adult: null, child: null, single: null }],
  deposit: null,
  balanceDue: "8 weeks before",
  fromPriceAs: "Lowest season",
  includesFlights: false,
  askTeamGroups: false,
  airports: [],
  airline: "",
  baggage: "",
  departureMode: "fixed",
  departures: [],
  included: DEFAULT_INCLUDED.map((label) => ({ label, state: "unset" as const })),
  extras: [],
  minTravellers: null,
  maxTravellers: null,
  bookAtLeast: "No minimum",
  cancellationRef: null,
  visaRef: null,
  notes: "",
  handoffSpecialRooms: false,
  handoffAll: false,
});

const SHORT = 120;
const LONG = 600;
const MAX_COVER = 90_000; // characters of the data URL

/** Turns anything a browser sent into a well-formed TripFields: unknown keys dropped, text trimmed and capped, numbers checked. */
export function cleanTrip(input: unknown): TripFields {
  const d = emptyTrip();
  const r = isRecord(input) ? input : {};
  const rows = <T>(v: unknown, max: number, f: (x: Record<string, unknown>) => T): T[] => (Array.isArray(v) ? v.filter(isRecord).slice(0, max).map(f) : []);
  const cover = typeof r.cover === "string" && /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(r.cover) && r.cover.length <= MAX_COVER ? r.cover : null;
  return {
    name: clean(r.name, SHORT),
    destination: clean(r.destination, SHORT),
    types: cleanList(r.types, 10, SHORT),
    description: clean(r.description, LONG),
    cover,
    nights: parseCount(r.nights as string | number | null),
    durationStyle: cleanOne(r.durationStyle, DURATION_STYLES, d.durationStyle),
    accommodation: clean(r.accommodation, SHORT) || d.accommodation,
    hotels: rows(r.hotels, 8, (h) => ({ name: clean(h.name, SHORT), stars: clampList(cleanNum(h.stars), 1, 5), board: clean(h.board, SHORT) || "Breakfast", nights: parseCount(h.nights as string | number | null) })),
    rooms: rows(r.rooms, 12, (x) => ({ name: clean(x.name, SHORT), supplement: parseMoney(x.supplement as string | number | null), sleeps: parseCount(x.sleeps as string | number | null) })),
    itinerary: rows(r.itinerary, 30, (x) => ({ days: clean(x.days, 20), text: clean(x.text, LONG) })),
    priceBasis: clean(r.priceBasis, SHORT) || d.priceBasis,
    childAges: clean(r.childAges, 20),
    infantPrice: parseMoney(r.infantPrice as string | number | null),
    seasons: rows(r.seasons, 12, (x) => ({ name: clean(x.name, SHORT), dates: clean(x.dates, SHORT), adult: parseMoney(x.adult as string | number | null), child: parseMoney(x.child as string | number | null), single: parseMoney(x.single as string | number | null) })),
    deposit: parseMoney(r.deposit as string | number | null),
    balanceDue: clean(r.balanceDue, SHORT) || d.balanceDue,
    fromPriceAs: clean(r.fromPriceAs, SHORT) || d.fromPriceAs,
    includesFlights: cleanBool(r.includesFlights),
    askTeamGroups: cleanBool(r.askTeamGroups),
    airports: cleanList(r.airports, 20, SHORT),
    airline: clean(r.airline, SHORT),
    baggage: clean(r.baggage, SHORT),
    departureMode: cleanOne(r.departureMode, DEPARTURE_MODES, "fixed"),
    departures: rows(r.departures, 40, (x) => ({ date: clean(x.date, 30), from: clean(x.from, SHORT), seats: parseCount(x.seats as string | number | null) })),
    included: rows(r.included, 40, (x) => ({ label: clean(x.label, SHORT), state: cleanOne(x.state, ["included", "excluded", "unset"] as const, "unset") })).filter((x) => x.label),
    extras: rows(r.extras, 20, (x) => ({ name: clean(x.name, SHORT), price: parseMoney(x.price as string | number | null), per: clean(x.per, 20) || "Person" })),
    minTravellers: parseCount(r.minTravellers as string | number | null),
    maxTravellers: parseCount(r.maxTravellers as string | number | null),
    bookAtLeast: clean(r.bookAtLeast, SHORT) || d.bookAtLeast,
    cancellationRef: typeof r.cancellationRef === "string" && r.cancellationRef ? r.cancellationRef.slice(0, 60) : null,
    visaRef: typeof r.visaRef === "string" && r.visaRef ? r.visaRef.slice(0, 60) : null,
    notes: clean(r.notes, LONG),
    handoffSpecialRooms: cleanBool(r.handoffSpecialRooms),
    handoffAll: cleanBool(r.handoffAll),
  };
}

/* ---------- dates ---------- */

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

/** "14 Jun 2027", "14 June 2027", "2027-06-14" or "14/06/2027" as a UTC date, or null. */
export function parseDay(text: string): Date | null {
  const t = text.trim().toLowerCase();
  let y: number, m: number, d: number;
  let x: RegExpMatchArray | null;
  if ((x = t.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/))) [y, m, d] = [+x[1]!, +x[2]! - 1, +x[3]!];
  else if ((x = t.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/))) [y, m, d] = [+x[3]!, +x[2]! - 1, +x[1]!];
  else if ((x = t.match(/^(\d{1,2})\s+([a-z]{3})[a-z]*\.?,?\s+(\d{4})$/)) && MONTHS.includes(x[2]!)) [y, m, d] = [+x[3]!, MONTHS.indexOf(x[2]!), +x[1]!];
  else return null;
  const date = new Date(Date.UTC(y, m, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === m && date.getUTCDate() === d ? date : null;
}

/** "14 Jun" (no year), the way the cards show the next departure. */
export const shortDay = (date: Date) => `${String(date.getUTCDate()).padStart(2, "0")} ${MONTHS[date.getUTCMonth()]!.replace(/^./, (c) => c.toUpperCase())}`;

/** The soonest departure that is today or later and has seats, or null. */
export function nextDeparture(t: TripFields, today = new Date()): { date: Date; from: string } | null {
  const start = Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate());
  const upcoming = t.departures
    .map((x) => ({ date: parseDay(x.date), from: x.from, seats: x.seats }))
    .filter((x): x is { date: Date; from: string; seats: number | null } => !!x.date && x.date.getTime() >= start && (x.seats ?? 1) > 0)
    .sort((a, b) => a.date.getTime() - b.date.getTime());
  return upcoming[0] ? { date: upcoming[0].date, from: upcoming[0].from } : null;
}

/* ---------- summaries ---------- */

export type Availability = "available" | "few" | "sold_out" | "request";

export function seatStatus(seats: number | null): Availability {
  return seats === null ? "available" : seats <= 0 ? "sold_out" : seats <= FEW_LEFT_SEATS ? "few" : "available";
}

/** Fixed departures decide it (any with room is Available, only a few seats left is Few left, all gone is Sold out); "any date" is Available and "on request" is On request. */
export function tripAvailability(t: TripFields): Availability {
  if (t.departureMode === "request") return "request";
  if (t.departureMode === "any" || t.departures.length === 0) return "available";
  const s = t.departures.map((x) => seatStatus(x.seats));
  return s.includes("available") ? "available" : s.includes("few") ? "few" : "sold_out";
}

const seasonPrices = (t: TripFields) => t.seasons.map((s) => s.adult).filter((n): n is number => n !== null);

/** The "from" price per person, by the trip's chosen rule (the lowest season unless it says otherwise). */
export function fromPrice(t: TripFields): number | null {
  const p = seasonPrices(t);
  if (p.length === 0) return null;
  if (t.fromPriceAs === "Highest season") return Math.max(...p);
  if (t.fromPriceAs === "Next departure") return p[0] ?? null;
  return Math.min(...p);
}

/** "7 nights / 8 days", "7 nights" or "8 days"; "" without nights. */
export function durationLabel(nights: number | null, style: DurationStyle): string {
  if (!nights) return "";
  const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;
  return style === "nights" ? plural(nights, "night") : style === "days" ? plural(nights + 1, "day") : `${plural(nights, "night")} / ${plural(nights + 1, "day")}`;
}

/** "from £1,190" parts for the cards: the price and "pp · 7 nights". */
export const nightsLabel = (n: number | null) => (n ? `${n} night${n === 1 ? "" : "s"}` : "");

/** The line under a trip card's price, e.g. "3 seasons · 2 room types". */
export function tripSummaryLine(t: TripFields): string {
  const parts: string[] = [];
  const seasons = t.seasons.filter((s) => s.name || s.adult !== null).length;
  if (seasons) parts.push(`${seasons} season${seasons === 1 ? "" : "s"}`);
  const rooms = t.rooms.filter((r) => r.name).length;
  if (rooms) parts.push(`${rooms} room type${rooms === 1 ? "" : "s"}`);
  else {
    const hotels = t.hotels.filter((h) => h.name).length;
    if (hotels > 1) parts.push(`${hotels} hotels`);
  }
  return parts.join(" · ");
}

export type CoverageItem = { label: string; done: boolean };

/** What Zeen can answer about this trip: one tick per thing a customer commonly asks. */
export function tripCoverage(t: TripFields): CoverageItem[] {
  const has = (s: string) => s.trim().length > 0;
  return [
    { label: "Name & destination", done: has(t.name) && has(t.destination) },
    { label: "Trip type", done: t.types.length > 0 },
    { label: "Prices", done: seasonPrices(t).length > 0 },
    { label: "Seasons", done: t.seasons.some((s) => has(s.name) && has(s.dates)) },
    { label: "Hotel", done: t.hotels.some((h) => has(h.name)) },
    { label: "Departures", done: t.departureMode !== "fixed" || t.departures.some((x) => has(x.date)) },
    { label: "Airports", done: t.airports.length > 0 },
    { label: "Included", done: t.included.some((x) => x.state !== "unset") },
    { label: "Deposit", done: t.deposit !== null },
    { label: "Day by day", done: t.itinerary.some((x) => has(x.text)) },
    { label: "Extras", done: t.extras.some((x) => has(x.name)) },
    { label: "Child prices", done: t.infantPrice !== null || t.seasons.some((s) => s.child !== null) },
  ];
}

/** Which of the six steps look filled in, for the step bar's ticks. Only the name is ever required to publish. */
export function tripStepsComplete(t: TripFields): boolean[] {
  const c = Object.fromEntries(tripCoverage(t).map((x) => [x.label, x.done]));
  return [
    !!c["Name & destination"] && !!c["Trip type"],
    !!t.nights && !!c["Hotel"],
    !!c["Prices"],
    !!c["Airports"] || !!c["Departures"] && t.departures.length > 0,
    !!c["Included"],
    t.minTravellers !== null || t.maxTravellers !== null || t.notes.trim().length > 0 || t.cancellationRef !== null || t.visaRef !== null,
  ];
}

/* ---------- the text the agent reads ---------- */

/** One labelled block for the knowledge base. Everything a reply may quote is spelled out; nothing is left to be guessed. */
export function tripToText(t: TripFields, currency: Currency = "GBP", refs: { cancellation?: string; visa?: string } = {}): string {
  const m = (n: number | null) => (n === null ? null : formatMoney(n, currency));
  const lines: string[] = [];
  const add = (label: string, value: string | null | undefined) => { if (value && value.trim()) lines.push(`${label}: ${value.trim()}`); };
  add("Trip", t.name);
  add("Destination", t.destination);
  add("Type", t.types.join(", "));
  add("About", t.description);
  add("Length", durationLabel(t.nights, t.durationStyle));
  add("Accommodation type", t.accommodation);
  for (const h of t.hotels.filter((x) => x.name)) add("Hotel", `${h.name}${h.stars ? `, ${h.stars} stars` : ""}, ${h.board}${h.nights ? `, ${nightsLabel(h.nights)}` : ""}`);
  for (const r of t.rooms.filter((x) => x.name)) add("Room type", `${r.name}, ${r.supplement === null ? "supplement not set" : r.supplement === 0 ? "included in the price" : `supplement ${m(r.supplement)} per person`}${r.sleeps ? `, sleeps ${r.sleeps}` : ""}`);
  for (const d of t.itinerary.filter((x) => x.text)) add(`Day ${d.days || ""}`.trim(), d.text);
  add("Price basis", t.priceBasis);
  for (const s of t.seasons.filter((x) => x.name || x.adult !== null)) {
    const bits = [s.dates && `dates ${s.dates}`, s.adult !== null && `adult ${m(s.adult)} per person`, s.child !== null && `child ${m(s.child)} per person`, s.single !== null && `single supplement ${m(s.single)}`].filter(Boolean);
    add(`Season ${s.name || ""}`.trim(), bits.join(", "));
  }
  const from = fromPrice(t);
  if (from !== null) add("From price", `${m(from)} per person (${t.fromPriceAs.toLowerCase()})`);
  add("Child ages", t.childAges ? `${t.childAges} pay the child price` : "");
  if (t.infantPrice !== null) add("Infants under 2", t.infantPrice === 0 ? "free" : `${m(t.infantPrice)}`);
  add("Deposit", t.deposit !== null ? `${m(t.deposit)} per person, balance due ${t.balanceDue.toLowerCase()}` : "");
  add("Flights", t.includesFlights ? "Prices include flights" : "Prices do not include flights");
  add("Departure airports", t.airports.join(", "));
  add("Airline", t.airline);
  add("Baggage", t.baggage);
  if (t.departureMode === "any") add("Departures", "Any date");
  else if (t.departureMode === "request") add("Departures", "On request, the team confirms dates");
  else for (const d of t.departures.filter((x) => x.date)) add("Departure", `${d.date}${d.from ? ` from ${d.from}` : ""}${d.seats === null ? "" : d.seats <= 0 ? ", sold out" : `, ${d.seats} seat${d.seats === 1 ? "" : "s"} left`}`);
  add("Included", t.included.filter((x) => x.state === "included").map((x) => x.label).join(", "));
  add("Not included", t.included.filter((x) => x.state === "excluded").map((x) => x.label).join(", "));
  for (const e of t.extras.filter((x) => x.name)) add("Optional extra", `${e.name}${e.price !== null ? `, ${m(e.price)} per ${e.per.toLowerCase()}` : ""}`);
  add("Travellers", t.minTravellers !== null || t.maxTravellers !== null ? `${t.minTravellers !== null ? `minimum ${t.minTravellers}` : ""}${t.minTravellers !== null && t.maxTravellers !== null ? ", " : ""}${t.maxTravellers !== null ? `maximum ${t.maxTravellers}` : ""}` : "");
  add("Book at least", t.bookAtLeast === "No minimum" ? "" : t.bookAtLeast);
  add("Cancellation", refs.cancellation);
  add("Passport and visa", refs.visa);
  add("Rules for the team", [t.askTeamGroups && "Ask the team before quoting a group of 8 or more.", t.handoffSpecialRooms && "Hand room-upgrade and special-room requests to the team.", t.handoffAll && "Hand every enquiry for this trip to the team.", t.notes].filter(Boolean).join(" "));
  return lines.join("\n");
}

/* ---------- the "how Zeen will answer" example (a front-end template, no AI call) ---------- */

const FULL_MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/** The first month named in a date text ("1 Apr – 30 Jun" gives April), or null. */
export function tripPreviewMonth(text: string): string | null {
  const i = MONTHS.findIndex((m) => text.toLowerCase().includes(m));
  return i >= 0 ? FULL_MONTHS[i]! : null;
}

export type TripPreview = { question: string; answer: string; bold: string | null };

/** An example question and the answer Zeen could give, built from what has been entered so far. `bold` is the price part to highlight. */
export function tripPreview(t: TripFields, currency: Currency = "GBP", today = new Date()): TripPreview {
  const place = t.name.trim().split(/\s+/)[0] || "this trip";
  const priced = t.seasons.find((s) => s.adult !== null);
  const month = priced ? tripPreviewMonth(priced.dates) : null;
  const question = `Any ${place} deals${month ? ` in ${month}` : ""} for 2?`;
  if (!t.name.trim() || !priced || priced.adult === null) return { question, answer: "I'll check the price with the team and come back to you.", bold: null };
  const bold = `${formatMoney(priced.adult, currency)} per person`;
  const bits: string[] = [];
  if (t.includesFlights && t.airports.length) bits.push(`flights from ${t.airports.map((a) => a.replace(/^London /, "")).join(" or ")}`);
  const inc = t.included.filter((x) => x.state === "included" && !/flight/i.test(x.label)).map((x) => (/[A-Z]/.test(x.label.slice(1)) ? x.label : x.label.toLowerCase()));
  bits.push(...inc);
  const withText = bits.length ? `, with ${bits.length > 1 ? `${bits.slice(0, -1).join(", ")} and ${bits[bits.length - 1]}` : bits[0]}` : "";
  const next = nextDeparture(t, today);
  const nextText = next ? ` Next departure is ${next.date.getUTCDate()} ${FULL_MONTHS[next.date.getUTCMonth()]}.` : "";
  const nights = t.nights ? ` for ${t.nights} night${t.nights === 1 ? "" : "s"}` : "";
  return { question, answer: `Our ${t.name} is ${bold}${month ? ` in ${month}` : ""}${nights}${withText}.${nextText} Would you like to book it?`, bold };
}
