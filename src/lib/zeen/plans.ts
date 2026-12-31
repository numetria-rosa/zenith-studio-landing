import type { WaPlan } from "@prisma/client";
import { packBudgetFromPriceGbp } from "@/lib/whatsapp-umrah/economics";
import type { Currency } from "./kb/money";

/* Zeen's two plans (the owner's decision, 2026-11-29). Zeen reuses the WaPlan values: STARTER is Starter, GROWTH is Agency Pro.
   `catalogue` is how many trips and group packages can be live together. It is there for reply quality: Zeen reads every one of
   them on each message only up to 30 (MAX_ALL_PACKAGES in kb/retrieve.ts); past that it would see just the closest few.
   `gbp` is what each currency's price is worth in pounds at a strong-pound rate (1.37 USD, 1.20 EUR, 1.90 CAD, 5.03 AED, 5.14 SAR, 14.2 SEK), rounded down to 50p.
   `aiBudget` is the month's AI spend, in pounds, at which Zeen pauses. The owner kept the Claude Haiku 4.5 backup and Pro at
   GBP 79, and accepted about 77% margin on Agency Pro (an exception to the 80% rule); Starter stays at 80% or more. */

/** Zeen's currencies: one per country page (scripts/zeen-pages/markets.mjs). CAD, AED, SAR and SEK since 2026-12-24. */
export const SOLD_CURRENCIES = ["GBP", "USD", "EUR", "CAD", "AED", "SAR", "SEK"] as const;
export type SoldCurrency = (typeof SOLD_CURRENCIES)[number];
export const soldCurrency = (c: Currency): SoldCurrency => SOLD_CURRENCIES.find((s) => s === c) ?? "GBP";

export type ZeenPlan = {
  name: string;
  replies: number;
  seats: number;
  catalogue: number;
  /** Upload your own spreadsheet and AI matches its columns (kb/smart-import.ts). Agency Pro only (owner's decision, 2026-11-30). */
  smartImport: boolean;
  price: Record<SoldCurrency, number>;
  gbp: Record<SoldCurrency, number>;
  infraGbp: number;
  aiBudget: Record<SoldCurrency, number>;
};

const STARTER: ZeenPlan = { name: "Starter", replies: 1000, seats: 1, catalogue: 15, smartImport: false, price: { GBP: 39, USD: 49, EUR: 45, CAD: 69, AED: 179, SAR: 189, SEK: 549 }, gbp: { GBP: 39, USD: 35.5, EUR: 37.5, CAD: 36, AED: 35.5, SAR: 36.5, SEK: 38.5 }, infraGbp: 1, aiBudget: { GBP: 3.5, USD: 3, EUR: 3.5, CAD: 3, AED: 3, SAR: 3, SEK: 3.5 } };
const AGENCY_PRO: ZeenPlan = { name: "Agency Pro", replies: 2500, seats: 3, catalogue: 30, smartImport: true, price: { GBP: 79, USD: 99, EUR: 89, CAD: 139, AED: 369, SAR: 379, SEK: 1090 }, gbp: { GBP: 79, USD: 72, EUR: 74, CAD: 73, AED: 73, SAR: 73.5, SEK: 76.5 }, infraGbp: 1.5, aiBudget: { GBP: 11, USD: 9.5, EUR: 10, CAD: 9.5, AED: 9.5, SAR: 9.5, SEK: 10 } };

/** For independent agents, sold through partners only (owner's decision, 2026-12-30): $15 a month for 150 replies. Not on the public
    page, its two hidden Whop plans (USD 15 a month, 150 a year) are in whop-ids.ts. At the full AI budget it keeps about 74%, an accepted exception to the
    80% rule. Only dollars are decided: the other prices are placeholders at Starter's ratio, for the type, and must not be sold. */
const SOLO: ZeenPlan = { name: "Solo", replies: 150, seats: 1, catalogue: 5, smartImport: false, price: { GBP: 12, USD: 15, EUR: 14, CAD: 21, AED: 55, SAR: 58, SEK: 169 }, gbp: { GBP: 12, USD: 10.5, EUR: 11.5, CAD: 11, AED: 10.5, SAR: 11, SEK: 11.5 }, infraGbp: 1, aiBudget: { GBP: 0.75, USD: 0.75, EUR: 0.75, CAD: 0.75, AED: 0.75, SAR: 0.75, SEK: 0.75 } };

/* ponytail: Tour Operator (PRO) is not sold yet, so it reads as Agency Pro. Give it its own entry when it has features of its own. */
export const zeenPlan = (plan: WaPlan | null | undefined): ZeenPlan => (!plan || plan === "STARTER" ? STARTER : plan === "SOLO" ? SOLO : AGENCY_PRO);
/** The plans that can move up to Agency Pro. */
export const canUpgrade = (plan: WaPlan | null | undefined) => plan === "STARTER" || plan === "SOLO";

/** Checked on the server for every Smart import step: hiding the button is not enough. */
export const smartImportAllowed = (sub: { plan: WaPlan; status: string } | null | undefined) => sub?.status === "ACTIVE" && zeenPlan(sub.plan).smartImport;

/** The free trial (the days are also set on the Whop plan): one small allowance, whichever plan was picked. The budget is above
    20 replies at the highest estimated cost, with room for Simulator tests. */
export const ZEEN_TRIAL = { days: 3, replies: 20, budgetGbp: 0.25 };

/** Paid yearly, in every currency: the price of 10 months, so 2 months free (owner's decision, 2026-12-07; pounds only until 2026-12-24). Replies still renew each calendar month.
    At the full AI budget this is about 79% margin on Starter and 74% on Agency Pro. */
export const zeenYearlyPrice = (plan: WaPlan, currency: SoldCurrency) => zeenPlan(plan).price[currency] * 10;

/** Zeen Business (owner's decision, 2026-12-08): offered on the public page and in emails to bigger agencies, set up on request.
    Nothing is built or sold in Whop until an agency asks; test replies with 100 trips first (past 30 Zeen reads only the closest). */
export const ZEEN_BUSINESS = { monthly: { GBP: 299, USD: 379, EUR: 339, CAD: 529, AED: 1399, SAR: 1449, SEK: 3990 } satisfies Record<SoldCurrency, number>, replies: 6000, seats: 10, catalogue: 100 };

/** Extra replies: 500 for this price, one-time. */
export const ZEEN_PACK_PRICE: Record<SoldCurrency, number> = { GBP: 15, USD: 19, EUR: 17, CAD: 27, AED: 69, SAR: 69, SEK: 199 };
export const ZEEN_PACK_GBP: Record<SoldCurrency, number> = { GBP: 15, USD: 13.5, EUR: 14, CAD: 14, AED: 13.5, SAR: 13, SEK: 14 };

export const zeenAiBudgetGbp = (plan: WaPlan | null | undefined, currency: SoldCurrency) => zeenPlan(plan).aiBudget[currency];
export const zeenPackBudgetGbp = (currency: SoldCurrency) => packBudgetFromPriceGbp(ZEEN_PACK_GBP[currency]);
