/* The quote and payment-link messages a person sends from the inbox. Prices come only from the agency's own trips and
   packages; anything the knowledge base cannot price is said plainly ("the team will confirm") and never guessed. */

import { formatMoney, type Currency } from "./kb/money";
import { adjustedTotal, includedLabels, whoText, type PackageFields } from "./kb/package";
import type { TripFields } from "./kb/trip";

export type Party = { adults: number; children: number; infants: number };
export type Priced = { total: number | null; deposit: number | null; note: string | null };

/** A trip for a group, at the chosen season: adults at the adult price, children at the child price (the adult price when
    there is none), infants at the infant price. No season price means no total. */
export function priceTrip(t: TripFields, seasonIndex: number, p: Party): Priced {
  const s = t.seasons[seasonIndex];
  const deposit = t.deposit === null ? null : t.deposit * (p.adults + p.children);
  if (!s || s.adult === null) return { total: null, deposit, note: "This season has no price yet." };
  const notes: string[] = [];
  if (p.children > 0 && s.child === null) notes.push("No child price is set, so children are priced as adults.");
  if (p.infants > 0 && t.infantPrice === null) notes.push("No infant price is set, so infants are not charged here. Check this before sending.");
  return { total: p.adults * s.adult + p.children * (s.child ?? s.adult) + p.infants * (t.infantPrice ?? 0), deposit, note: notes.join(" ") || null };
}

// Month names in Zeen's ten languages, by month number. Whole names only: "mar" is also the sea in Spanish.
export const MONTH_NAMES = new Map(["en", "fr", "es", "de", "it", "pt", "tr", "sv", "ur", "ar"].flatMap((l) => Array.from({ length: 12 }, (_, m): [string, number] => [new Intl.DateTimeFormat(l, { month: "long" }).format(new Date(2027, m, 15)).toLowerCase(), m])));
export const ENGLISH = [...MONTH_NAMES.keys()].slice(0, 12);
/** "14 juni", "14. Juni" and "3 de agosto" as "14 June" and "3 August", so a date is read the same in every language (seen live: a
    Swedish "14 juni" found no season, 2026-12-24). English dates are left exactly as they are. */
export const englishMonths = (text: string) =>
  text.replace(/(\d)?(\.|º|er|:?e)?(\s+)(?:de |d['’])?(\p{L}+)|\p{L}+/giu, (all, digit: string | undefined, _mark, _space, after: string | undefined) => {
    const month = MONTH_NAMES.get((after ?? all).toLowerCase());
    if (month === undefined || (after ?? all).toLowerCase() === ENGLISH[month]) return all;
    const name = ENGLISH[month]!.replace(/^./, (c) => c.toUpperCase());
    return after ? `${digit ?? ""} ${name}` : name;
  });

const MONTH = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const LAST_DAY = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
/** Every "14 Jun" or "Aug" in a text. A day range like "14–21 Jun" counts from its first day. */
export const datesIn = (text: string) =>
  [...englishMonths(text).matchAll(/(?:\b(\d{1,2})(?:\s*[–-]\s*\d{1,2})?\s+)?\b(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\b/gi)].map((m) => ({ day: m[1] ? Number(m[1]) : null, month: MONTH.indexOf(m[2]!.slice(0, 3).toLowerCase()) }));

/** The season that covers the customer's travel dates, or null when that isn't certain: a quote must never start on a guessed price.
    Seasons repeat each year here, so years are ignored; two seasons that both fit also give null. */
export function seasonFor(seasons: { dates: string }[], travelDates: string | null): number | null {
  if (seasons.length === 1) return 0;
  const want = datesIn(travelDates ?? "")[0];
  if (!want) return null;
  const at = (month: number, day: number) => month * 100 + day;
  const first = at(want.month, want.day ?? 1);
  const last = at(want.month, want.day ?? LAST_DAY[want.month]!);
  const fits = seasons.flatMap((s, i) => {
    const [a, b] = datesIn(s.dates);
    if (!a || !b) return [];
    const from = at(a.month, a.day ?? 1);
    const to = at(b.month, b.day ?? LAST_DAY[b.month]!);
    const covers = (d: number) => (from <= to ? d >= from && d <= to : d >= from || d <= to);
    // A month with no day must sit wholly inside one season.
    return covers(first) && covers(last) ? [i] : [];
  });
  return fits.length === 1 ? fits[0]! : null;
}

/** A package for a group. The package's own group pays the group total; a bigger group uses the extra-person prices when the
    package allows it. Anything else has no total. */
export function pricePackage(f: PackageFields, p: Party): Priced {
  if (f.total === null) return { total: null, deposit: f.deposit, note: "This package has no price yet." };
  if (p.adults === f.adults && p.children === f.children && p.infants === f.infants) return { total: f.total, deposit: f.deposit, note: null };
  const adjusted = f.adjustForExtra ? adjustedTotal(f, p) : null;
  if (adjusted !== null) return { total: adjusted, deposit: f.deposit, note: "Worked out from the extra-person prices. Confirm it before sending." };
  return { total: null, deposit: f.deposit, note: `This package is priced for ${whoText(f)}. Set the total yourself for a different group.` };
}

export type QuoteInput = { firstName: string; title: string; nights: number | null; party: Party; total: number; deposit: number | null; included: string[]; validDays: number; currency: Currency; agencyName: string };

export function quoteMessage(q: QuoteInput): string {
  const lines = [
    `Hi ${q.firstName}, here is your quote from ${q.agencyName}:`,
    "",
    `${q.title}${q.nights ? ` (${q.nights} night${q.nights === 1 ? "" : "s"})` : ""}`,
    `For ${whoText(q.party)}`,
    `Total: ${formatMoney(q.total, q.currency)}`,
    ...(q.deposit !== null && q.deposit > 0 ? [`Deposit to book: ${formatMoney(q.deposit, q.currency)}`] : []),
    ...(q.included.length ? [`Includes: ${q.included.join(", ")}`] : []),
    "",
    `This price is held for ${q.validDays} day${q.validDays === 1 ? "" : "s"}, subject to availability. Reply here to go ahead.`,
  ];
  return lines.join("\n");
}

export const includedFromPackage = includedLabels;
export const includedFromTrip = (t: TripFields) => t.included.filter((x) => x.state === "included").map((x) => x.label);

/** A payment link must be the agency's own https page. Zenith never takes or holds the money. */
export function cleanPaymentUrl(raw: string): string | null {
  try {
    const u = new URL(raw.trim());
    return u.protocol === "https:" && u.hostname.includes(".") && !u.username && !u.password ? u.toString() : null;
  } catch {
    return null;
  }
}

export function paymentLinkMessage(a: { firstName: string; amount: number | null; what: string; url: string; currency: Currency; agencyName: string }): string {
  const amount = a.amount !== null && a.amount > 0 ? ` of ${formatMoney(a.amount, a.currency)}` : "";
  return [`Hi ${a.firstName}, here is the payment link from ${a.agencyName} for your payment${amount}${a.what.trim() ? ` (${a.what.trim()})` : ""}:`, a.url, "", "Pay only through this link. We will never ask you to send card details in this chat."].join("\n");
}
