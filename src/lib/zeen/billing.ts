import type { WaPlan, WaSubscriptionStatus } from "@prisma/client";
import { formatMoney, type Currency } from "./kb/money";
import { ZEEN_PACK_PRICE, ZEEN_TRIAL, soldCurrency, zeenPlan } from "./plans";

/* What the Settings page shows about the subscription. Pure. */

export type ZeenBilling = {
  planName: string;
  active: boolean;
  statusLabel: string;
  replies: number;
  catalogue: number;
  price: string;
  canCancel: boolean;
  trialNote: string | null;
  /** The pack price, when the owner can buy one (paid and active). */
  packPrice: string | null;
  /** The Agency Pro price, when the owner can upgrade (an active Starter). */
  upgrade: string | null;
};

type Sub = { plan: WaPlan; status: WaSubscriptionStatus; whopMembershipId: string | null; trialEndsAt: Date | null };

export function billingFor(sub: Sub, currency: Currency): ZeenBilling {
  const sold = soldCurrency(currency);
  const plan = zeenPlan(sub.plan);
  const active = sub.status === "ACTIVE";
  const trial = active && !!sub.trialEndsAt;
  return {
    planName: `Zeen ${plan.name}`,
    active,
    statusLabel: trial ? "Free trial" : active ? "Active" : sub.status === "PAST_DUE" ? "Payment due" : "Cancelled",
    replies: plan.replies,
    catalogue: plan.catalogue,
    price: formatMoney(plan.price[sold], sold),
    canCancel: !!sub.whopMembershipId && active,
    trialNote: trial ? `Free trial: ${ZEEN_TRIAL.replies} AI replies until your first payment on ${sub.trialEndsAt!.toLocaleDateString("en-GB", { day: "numeric", month: "long", timeZone: "UTC" })}.` : null,
    packPrice: active && !trial ? formatMoney(ZEEN_PACK_PRICE[sold], sold) : null,
    upgrade: active && sub.plan === "STARTER" ? `${formatMoney(zeenPlan("GROWTH").price[sold], sold)} a month` : null,
  };
}
