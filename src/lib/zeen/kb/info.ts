/* A Zeen travel general-info card: facts about the agency that are not a trip or one question (About, Hours, Payments, Protection, Visas...). */

import { clean, cleanBool, cleanList, cleanLong, cleanOne, isRecord } from "./clean";

export const INFO_TYPES = ["about", "hours", "payments", "protection", "visas", "special", "other"] as const;
export type InfoType = (typeof INFO_TYPES)[number];
/** The six cards every agency sees from the start; "other" is for anything extra. */
export const STANDARD_INFO: Exclude<InfoType, "other">[] = ["about", "hours", "payments", "protection", "visas", "special"];

export type InfoMeta = { label: string; color: string; icon: "house" | "clock" | "card" | "shield" | "globe" | "userCheck" | "doc"; when: string };
export const INFO_META: Record<InfoType, InfoMeta> = {
  about: { label: "About us", color: "#5CC8FF", icon: "house", when: "When customers ask who you are" },
  hours: { label: "Hours & contact", color: "#FFD27A", icon: "clock", when: "When customers ask to call or visit" },
  payments: { label: "Payments", color: "#3DDC97", icon: "card", when: "When customers ask how to pay" },
  protection: { label: "Protection", color: "#C7B0FF", icon: "shield", when: "When customers ask if they're protected" },
  visas: { label: "Visas & documents", color: "#9BDDFF", icon: "globe", when: "When customers ask about visas" },
  special: { label: "Special requests", color: "#FF9BB0", icon: "userCheck", when: "When customers mention special needs" },
  other: { label: "Other", color: "#A9AEBA", icon: "doc", when: "When it comes up" },
};

/** The title a standard card starts with (the design's wording; the protection title depends on the agency's country). */
export function defaultInfoTitle(type: InfoType, agencyName: string, country = "GB"): string {
  return type === "about" ? `About ${agencyName}` : type === "hours" ? "Opening hours & contact" : type === "payments" ? "Payment methods" : type === "protection" ? (country === "GB" ? "ATOL & financial protection" : "Financial protection") : type === "visas" ? "Visa guidance by country" : type === "special" ? "Accessibility & special requests" : "";
}

export const REVIEW_EVERY = ["never", "1m", "3m", "6m", "12m"] as const;
export const REVIEW_LABEL: Record<(typeof REVIEW_EVERY)[number], string> = { never: "Never", "1m": "Every month", "3m": "Every 3 months", "6m": "Every 6 months", "12m": "Every year" };
const MONTHS: Record<(typeof REVIEW_EVERY)[number], number> = { never: 0, "1m": 1, "3m": 3, "6m": 6, "12m": 12 };

export type InfoFields = {
  type: InfoType;
  title: string;
  content: string;
  /** "Zeen uses this when customers ask about ..." */
  useWhen: string;
  destinations: string[];
  sourceUrl: string;
  reviewEvery: (typeof REVIEW_EVERY)[number];
  /** ISO timestamp of the last save, so the review reminder counts from it. */
  reviewedAt: string;
  /** Add "please check official advice" to replies that use this. */
  officialAdvice: boolean;
};

export const emptyInfo = (type: InfoType = "other"): InfoFields => ({ type, title: "", content: "", useWhen: "", destinations: [], sourceUrl: "", reviewEvery: "never", reviewedAt: "", officialAdvice: type === "visas" });

export function cleanInfo(input: unknown): InfoFields {
  const r = isRecord(input) ? input : {};
  const type = cleanOne(r.type, INFO_TYPES, "other");
  const url = clean(r.sourceUrl, 300);
  return {
    type,
    title: clean(r.title, 120),
    content: cleanLong(r.content, 2000),
    useWhen: clean(r.useWhen, 200),
    destinations: cleanList(r.destinations, 30, 80),
    sourceUrl: /^https?:\/\/\S+$/i.test(url) ? url : "",
    reviewEvery: cleanOne(r.reviewEvery, REVIEW_EVERY, "never"),
    reviewedAt: typeof r.reviewedAt === "string" && !Number.isNaN(Date.parse(r.reviewedAt)) ? new Date(r.reviewedAt).toISOString() : "",
    officialAdvice: r.officialAdvice === undefined ? type === "visas" : cleanBool(r.officialAdvice),
  };
}

/** True when the card has a review rhythm and that time has passed since it was last saved. */
export function reviewDue(f: Pick<InfoFields, "reviewEvery" | "reviewedAt">, now = new Date()): boolean {
  const months = MONTHS[f.reviewEvery];
  if (!months || !f.reviewedAt) return false;
  const due = new Date(f.reviewedAt);
  due.setUTCMonth(due.getUTCMonth() + months);
  return due.getTime() <= now.getTime();
}

export function infoToText(f: InfoFields): string {
  const lines = [`Info: ${f.title} (${INFO_META[f.type].label})`, `Content: ${f.content}`];
  if (f.useWhen) lines.push(`Use when customers ask about: ${f.useWhen}`);
  if (f.destinations.length) lines.push(`Destinations: ${f.destinations.join(", ")}`);
  if (f.sourceUrl) lines.push(`Source: ${f.sourceUrl}`);
  if (f.officialAdvice) lines.push("Add a short reminder to check official advice.");
  return lines.join("\n");
}
