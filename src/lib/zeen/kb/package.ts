/* A Zeen travel package: a ready-made bundle with ONE price for the whole group. Per person is the total divided by the people who
   pay (adults and children); infants under 2 travel free. The same form values, agent text and summaries as trips (see trip.ts). */

import { clean, cleanBool, cleanOne, isRecord } from "./clean";
import { formatMoney, parseCount, parseMoney, type Currency } from "./money";
import { DEFAULT_INCLUDED, fromPrice, tripPreviewMonth, type TripFields } from "./trip";

export const GROUPS = ["Couple", "Family", "Friends", "Group"] as const;
export type Group = (typeof GROUPS)[number];
export const GROUP_HINT: Record<Group, string> = { Couple: "Honeymoons, anniversaries", Family: "Parents and children", Friends: "Small groups, 3–8", Group: "Companies, clubs, 9+" };
/** The colour each group has on cards and pills. */
export const GROUP_COLOR: Record<Group, string> = { Couple: "#FF9BB0", Family: "#FFD27A", Friends: "#9BDDFF", Group: "#C7B0FF" };
export const ROOMS = ["1 double room (sleeps 2)", "1 twin room (sleeps 2)", "1 family room (sleeps 4)", "2 double rooms (sleeps 4)", "2 twin rooms (sleeps 4)", "2 family rooms (sleeps 8)", "1 villa", "Shared chalet", "Rooms to be confirmed"] as const;
export const SOLD_OUT = ["Offer the trip instead", "Show as sold out", "Hand off to the team"] as const;
export const DATE_MODES = ["window", "specific"] as const;
export type DateMode = (typeof DATE_MODES)[number];

export type PackageFields = {
  name: string;
  group: Group;
  /** The trip this is based on (a TRIP document id), or null for a custom package. */
  tripRef: string | null;
  description: string;
  adults: number;
  children: number;
  infants: number;
  rooms: string;
  childAges: string;
  adjustForExtra: boolean;
  extraAdult: number | null;
  extraChild: number | null;
  extraInfant: number | null;
  total: number | null;
  deposit: number | null;
  balanceDue: string;
  /** ISO date (yyyy-mm-dd) the price is valid until, or "". */
  validUntil: string;
  showAsDeal: boolean;
  mentionPerPerson: boolean;
  travelWindow: string;
  airports: string;
  dateMode: DateMode;
  dates: string[];
  capacity: number | null;
  soldOut: string;
  included: { label: string; on: boolean }[];
  notIncluded: string;
  /** What each person may bring. Copied from the trip when one is chosen, then the owner's own to change. */
  baggage: string;
};

export const emptyPackage = (): PackageFields => ({
  name: "",
  group: "Couple",
  tripRef: null,
  description: "",
  adults: 2,
  children: 0,
  infants: 0,
  rooms: "1 double room (sleeps 2)",
  childAges: "2–11",
  adjustForExtra: false,
  extraAdult: null,
  extraChild: null,
  extraInfant: null,
  total: null,
  deposit: null,
  balanceDue: "8 weeks before",
  validUntil: "",
  showAsDeal: false,
  mentionPerPerson: true,
  travelWindow: "",
  airports: "Same as trip",
  dateMode: "window",
  dates: [],
  capacity: null,
  soldOut: "Offer the trip instead",
  included: DEFAULT_INCLUDED.slice(0, 6).map((label) => ({ label, on: false })),
  notIncluded: "",
  baggage: "",
});

export function cleanPackage(input: unknown): PackageFields {
  const d = emptyPackage();
  const r = isRecord(input) ? input : {};
  const people = (v: unknown, min: number, fallback: number) => Math.min(30, Math.max(min, parseCount(v as string | number | null) ?? fallback));
  const list = Array.isArray(r.included) ? r.included.filter(isRecord).slice(0, 30).map((x) => ({ label: clean(x.label, 120), on: cleanBool(x.on) })).filter((x) => x.label) : d.included;
  return {
    name: clean(r.name, 120),
    group: cleanOne(r.group, GROUPS, d.group),
    tripRef: typeof r.tripRef === "string" && r.tripRef ? r.tripRef.slice(0, 60) : null,
    description: clean(r.description, 600),
    adults: people(r.adults, 1, d.adults),
    children: people(r.children, 0, 0),
    infants: people(r.infants, 0, 0),
    rooms: clean(r.rooms, 120) || d.rooms,
    childAges: clean(r.childAges, 20),
    adjustForExtra: cleanBool(r.adjustForExtra),
    extraAdult: parseMoney(r.extraAdult as string | number | null),
    extraChild: parseMoney(r.extraChild as string | number | null),
    extraInfant: parseMoney(r.extraInfant as string | number | null),
    total: parseMoney(r.total as string | number | null),
    deposit: parseMoney(r.deposit as string | number | null),
    balanceDue: clean(r.balanceDue, 60) || d.balanceDue,
    validUntil: /^\d{4}-\d{2}-\d{2}$/.test(String(r.validUntil ?? "")) ? String(r.validUntil) : "",
    showAsDeal: cleanBool(r.showAsDeal),
    mentionPerPerson: r.mentionPerPerson === undefined ? true : cleanBool(r.mentionPerPerson),
    travelWindow: clean(r.travelWindow, 120),
    airports: clean(r.airports, 120) || d.airports,
    dateMode: cleanOne(r.dateMode, DATE_MODES, "window"),
    dates: Array.isArray(r.dates) ? r.dates.map((x) => clean(x, 30)).filter(Boolean).slice(0, 30) : [],
    capacity: parseCount(r.capacity as string | number | null),
    soldOut: clean(r.soldOut, 60) || d.soldOut,
    included: list,
    notIncluded: clean(r.notIncluded, 300),
    baggage: clean(r.baggage, 200),
  };
}

/* ---------- the group and the price ---------- */

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** "2 adults, 2 children" (and ", 1 infant" when there is one). */
export function whoText(p: Pick<PackageFields, "adults" | "children" | "infants">): string {
  const bits = [plural(p.adults, "adult", "adults")];
  if (p.children) bits.push(plural(p.children, "child", "children"));
  if (p.infants) bits.push(plural(p.infants, "infant", "infants"));
  return bits.join(", ");
}

/** "2A · 2C · 1I", as the cards show it. */
export const whoShort = (p: Pick<PackageFields, "adults" | "children" | "infants">) => [`${p.adults}A`, p.children && `${p.children}C`, p.infants && `${p.infants}I`].filter(Boolean).join(" · ");

export const travellers = (p: Pick<PackageFields, "adults" | "children" | "infants">) => p.adults + p.children + p.infants;
export const payingPeople = (p: Pick<PackageFields, "adults" | "children">) => p.adults + p.children;

/** The group total divided by the people who pay (adults and children); infants are free. Null without a total. */
export function perPayingPerson(p: Pick<PackageFields, "adults" | "children" | "total">): number | null {
  const payers = payingPeople(p);
  return p.total === null || payers < 1 ? null : Math.round(p.total / payers);
}

/** What the same group would pay booking the trip separately, at the trip's "from" season (adults, children, and infants at the infant price). Null when there is no trip price. */
export function bookedSeparately(p: Pick<PackageFields, "adults" | "children" | "infants">, trip: TripFields | null): number | null {
  if (!trip) return null;
  const from = fromPrice(trip);
  if (from === null) return null;
  const season = trip.seasons.find((s) => s.adult === from) ?? trip.seasons.find((s) => s.adult !== null);
  const child = season?.child ?? from;
  return p.adults * from + p.children * child + p.infants * (trip.infantPrice ?? 0);
}

/** The price of a different-sized group, from the extra-people prices: the package total plus each extra adult, child and infant. Null if a needed price is missing. */
export function adjustedTotal(p: PackageFields, group: { adults: number; children: number; infants: number }): number | null {
  if (p.total === null) return null;
  const add = (n: number, price: number | null) => (n > 0 ? (price === null ? NaN : n * price) : 0);
  const sum = p.total + add(group.adults - p.adults, p.extraAdult) + add(group.children - p.children, p.extraChild) + add(group.infants - p.infants, p.extraInfant);
  return Number.isFinite(sum) && group.adults >= p.adults && group.children >= p.children && group.infants >= p.infants ? sum : null;
}

export const includedLabels = (p: PackageFields) => p.included.filter((x) => x.on).map((x) => x.label);

/** Choosing a trip: its baggage is filled in, unless the owner already wrote their own. */
export function withTrip(p: PackageFields, tripRef: string | null, next: TripFields | null, previous: TripFields | null): Pick<PackageFields, "tripRef" | "baggage"> {
  const untouched = !p.baggage.trim() || p.baggage === previous?.baggage;
  return { tripRef, baggage: untouched ? next?.baggage ?? "" : p.baggage };
}

/* ---------- summaries ---------- */

export type CoverageItem = { label: string; done: boolean };

export function packageCoverage(p: PackageFields): CoverageItem[] {
  return [
    { label: "Group", done: p.name.trim().length > 0 },
    { label: "Total price", done: p.total !== null },
    { label: "Trip", done: p.tripRef !== null || p.description.trim().length > 0 },
    { label: "Dates", done: p.travelWindow.trim().length > 0 || p.dates.length > 0 },
    { label: "Included", done: includedLabels(p).length > 0 },
    { label: "Deposit", done: p.deposit !== null },
    { label: "Extra people", done: p.adjustForExtra && (p.extraAdult !== null || p.extraChild !== null) },
    { label: "Not included", done: p.notIncluded.trim().length > 0 },
  ];
}

/** Which of the six steps look filled in. Only the name is ever required to publish. */
export function packageStepsComplete(p: PackageFields): boolean[] {
  return [p.name.trim().length > 0, p.adults >= 1, p.total !== null, p.travelWindow.trim().length > 0 || p.dates.length > 0, includedLabels(p).length > 0, false];
}

/* ---------- the text the agent reads ---------- */

export function packageToText(p: PackageFields, currency: Currency = "GBP", trip: { name: string; nights: number | null } | null = null): string {
  const m = (n: number | null) => (n === null ? null : formatMoney(n, currency));
  const lines: string[] = [];
  const add = (label: string, value: string | null | undefined) => { if (value && value.trim()) lines.push(`${label}: ${value.trim()}`); };
  add("Package", `${p.name} (${p.group})`);
  add("Based on trip", trip ? `${trip.name}${trip.nights ? `, ${trip.nights} nights` : ""}` : "");
  add("About", p.description);
  add("Group this price is for", `${whoText(p)}${p.rooms ? `, ${p.rooms}` : ""}`);
  add("Children's ages", p.childAges ? `${p.childAges} count as children. Infants under 2 travel free` : "Infants under 2 travel free");
  const per = perPayingPerson(p);
  add("Price for the whole group", p.total === null ? "" : `${m(p.total)} in total for ${whoText(p)}${per !== null && p.mentionPerPerson ? `, about ${m(per)} per paying person` : ""}`);
  if (p.showAsDeal) add("Deal", "Mention the saving against booking the trip separately");
  if (p.adjustForExtra) add("A different group size", `Each extra adult ${m(p.extraAdult) ?? "price not set"}, each extra child ${m(p.extraChild) ?? "price not set"}, each infant ${m(p.extraInfant) ?? "price not set"}. Quote this as a guide and tell the team to confirm.`);
  add("Deposit", p.deposit === null ? "" : `${m(p.deposit)} for the group, balance due ${p.balanceDue.toLowerCase()}`);
  add("Price valid until", p.validUntil);
  add("Travel window", p.dateMode === "window" ? p.travelWindow : "");
  if (p.dateMode === "specific") add("Departure dates", p.dates.join(", "));
  add("Departure airports", p.airports);
  add("Available", p.capacity === null ? "" : `${p.capacity} packages can be sold. When sold out: ${p.soldOut.toLowerCase()}`);
  add("Included", includedLabels(p).join(", "));
  add("Not included", p.notIncluded);
  add("Baggage", p.baggage);
  return lines.join("\n");
}

/* ---------- the "how Zeen will answer" example (a front-end template, no AI call) ---------- */

export type PackagePreview = { question: string; answer: string; bold: string | null };

export function packagePreview(p: PackageFields, trip: TripFields | null, currency: Currency = "GBP"): PackagePreview {
  const place = trip?.destination.split(",")[0]?.trim() || trip?.name.split(/\s+/)[0] || p.name.split(/\s+/)[0] || "this trip";
  const month = tripPreviewMonth(p.travelWindow);
  const kids = p.children ? ` and ${p.children} ${p.children === 1 ? "kid" : "kids"}` : "";
  const question = `Price for ${place}${month ? ` in ${month}` : ""}, ${p.adults} ${p.adults === 1 ? "adult" : "adults"}${kids}?`;
  if (!p.name.trim() || p.total === null) return { question, answer: "I'll check the price with the team and come back to you.", bold: null };
  const bold = `${formatMoney(p.total, currency)} in total`;
  const per = perPayingPerson(p);
  const inc = includedLabels(p).map((x) => (/[A-Z]/.test(x.slice(1)) ? x : x.toLowerCase()));
  const withText = inc.length ? `, with ${inc.length > 1 ? `${inc.slice(0, -1).join(", ")} and ${inc[inc.length - 1]}` : inc[0]}` : "";
  const perText = per !== null && p.mentionPerPerson ? ` (about ${formatMoney(per, currency)} each)` : "";
  return { question, answer: `Our ${p.name} package is ${bold} for ${whoText(p).replace(", ", " and ")}${perText}${withText}. Shall I check dates?`, bold };
}

