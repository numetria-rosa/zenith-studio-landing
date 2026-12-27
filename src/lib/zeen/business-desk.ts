import type { BusinessRequest } from "./business-request";
import { ZEEN_BUSINESS } from "./plans";

/* Working through the Zeen Business requests in the admin: where each one stands, when the promised answer is due, and the reply to
   start from. The page and the popup promise an answer within 1 business day, with a demo and a checkout link. */

export const BUSINESS_STATUSES = { NEW: "New", CONTACTED: "Contacted", DEMO_SENT: "Demo sent", WON: "Won", LOST: "Lost" } as const;
export type BusinessStatus = keyof typeof BUSINESS_STATUSES;
export const isBusinessStatus = (s: string): s is BusinessStatus => Object.hasOwn(BUSINESS_STATUSES, s);
export const isOpenRequest = (r: { status: string }) => r.status !== "WON" && r.status !== "LOST";

/** The same time on the next weekday; for a request sent at the weekend, the end of Monday.
    ponytail: UTC and no bank holidays, so on a holiday it only asks for the answer a day early. */
export function replyDueAt(createdAt: Date): Date {
  const due = new Date(createdAt);
  const weekend = due.getUTCDay() === 0 || due.getUTCDay() === 6;
  do due.setUTCDate(due.getUTCDate() + 1);
  while (due.getUTCDay() === 0 || due.getUTCDay() === 6);
  if (weekend) due.setUTCHours(17, 0, 0, 0);
  return due;
}

export function dueLabel(due: Date, now: Date): { text: string; late: boolean } {
  const min = Math.round((due.getTime() - now.getTime()) / 60_000);
  const abs = Math.abs(min);
  const span = abs < 60 ? `${abs} min` : abs < 48 * 60 ? `${Math.round(abs / 60)} h` : `${Math.round(abs / 1440)} days`;
  return min < 0 ? { text: `Reply is ${span} late`, late: true } : { text: `Reply within ${span}`, late: false };
}

export const replySubject = (r: Pick<BusinessRequest, "agencyName">) => `Zeen Business for ${r.agencyName}`;

/** A link still to be pasted looks like [demo link]; the reply can't be sent while one is left. */
export const hasPlaceholder = (text: string) => /\[(demo|checkout) link\]/i.test(text);

export function replyText(r: Pick<BusinessRequest, "agencyName" | "name" | "trips" | "whatsapp" | "billing">): string {
  const b = ZEEN_BUSINESS;
  return [
    `Hi ${r.name.split(" ")[0]},`,
    `Thank you for asking about Zeen Business for ${r.agencyName}.`,
    "This is your demo dashboard, so you can see how it looks and works before you pay anything:\n[demo link]",
    r.billing === "Invoice and bank transfer"
      ? "You asked to pay by invoice and bank transfer. That is on the yearly plan. Send me the company name and address for the invoice and I will prepare it."
      : `When you are ready, this is your checkout link for the ${r.billing === "Yearly by card" ? "yearly" : "monthly"} plan:\n[checkout link]`,
    `Zeen Business gives you up to ${b.replies.toLocaleString("en-GB")} AI replies a month, ${b.seats} team seats and up to ${b.catalogue} live trips and group packages, on one WhatsApp number that your whole team answers from.`,
    ...(r.trips === "More than 100" ? [`You told me you have more than 100 trips. Up to ${b.catalogue} can be live at the same time, so start with the ones you are selling now and swap them as the seasons change.`] : []),
    ...(r.whatsapp === "Yes, WhatsApp Business" ? [] : ["Zeen answers on a WhatsApp Business number. You told me you do not have one yet, and I can show you how to set it up."]),
    "You can set everything up yourself from the dashboard. If you would like help, reply with a time that suits you and we will do it together in a free 15 minute call.",
    "Zouhour\nFounder, Zenith Studio\nhello@zenith-studio.site",
  ].join("\n\n");
}
