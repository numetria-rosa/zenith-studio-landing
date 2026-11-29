import type { WaPlan } from "@prisma/client";
import type { SoldCurrency } from "./plans";

/* Zeen's Whop plans, one per tier and currency (a Whop plan has one currency). The ids are printed by
   scripts/create-zeen-whop-plans.mjs; they are public (they appear in checkout links), so they live in code like the Umrah ones.
   An empty id means "not created yet": it never matches a payment, and checkout buttons say so.
   `trial` plans start with the free trial and are what the public page sells. The `upgrade` plans are Agency Pro without a trial,
   used only by the Upgrade button, so moving up never gives a second free period. */

export type ZeenWhopPlan = { plan: WaPlan; currency: SoldCurrency; kind: "trial" | "upgrade"; id: string };

export const ZEEN_WHOP_PLANS: ZeenWhopPlan[] = [
  { plan: "STARTER", currency: "GBP", kind: "trial", id: "" },
  { plan: "STARTER", currency: "USD", kind: "trial", id: "" },
  { plan: "STARTER", currency: "EUR", kind: "trial", id: "" },
  { plan: "GROWTH", currency: "GBP", kind: "trial", id: "" },
  { plan: "GROWTH", currency: "USD", kind: "trial", id: "" },
  { plan: "GROWTH", currency: "EUR", kind: "trial", id: "" },
  { plan: "GROWTH", currency: "GBP", kind: "upgrade", id: "" },
  { plan: "GROWTH", currency: "USD", kind: "upgrade", id: "" },
  { plan: "GROWTH", currency: "EUR", kind: "upgrade", id: "" },
];

/** One-time plans for a pack of 500 extra replies. */
export const ZEEN_PACK_PLAN_IDS: Record<SoldCurrency, string> = { GBP: "", USD: "", EUR: "" };

export const zeenWhopPlan = (planId: string | null | undefined): ZeenWhopPlan | null => (planId ? (ZEEN_WHOP_PLANS.find((p) => p.id === planId) ?? null) : null);
export const zeenUpgradePlanId = (currency: SoldCurrency): string => ZEEN_WHOP_PLANS.find((p) => p.kind === "upgrade" && p.currency === currency)?.id ?? "";
