import type { WaPlan } from "@prisma/client";
import type { SoldCurrency } from "./plans";

/* Zeen's Whop plans, one per tier and currency (a Whop plan has one currency). The ids are printed by
   scripts/create-zeen-whop-plans.mjs; they are public (they appear in checkout links), so they live in code like the Umrah ones.
   Created 2026-11-29 on the hidden products prod_5V90IDjbMnB9o (plans) and prod_IFHRzlVggnyGb (extra replies).
   An empty id means "not created yet": it never matches a payment, and checkout buttons say so.
   `trial` plans start with the free trial and are what the public page sells. The `upgrade` plans are Agency Pro without a trial,
   used only by the Upgrade button, so moving up never gives a second free period. */

export type ZeenWhopPlan = { plan: WaPlan; currency: SoldCurrency; kind: "trial" | "upgrade"; yearly?: true; id: string };

export const ZEEN_WHOP_PLANS: ZeenWhopPlan[] = [
  { plan: "STARTER", currency: "GBP", kind: "trial", id: "plan_fvHXY8eZiWsCC" },
  { plan: "STARTER", currency: "USD", kind: "trial", id: "plan_1eCrVq08vkyJk" },
  { plan: "STARTER", currency: "EUR", kind: "trial", id: "plan_nDRyBTv7pG4Fm" },
  { plan: "GROWTH", currency: "GBP", kind: "trial", id: "plan_GmiQnW0K2vlId" },
  { plan: "GROWTH", currency: "USD", kind: "trial", id: "plan_14n1rt8PuatXG" },
  { plan: "GROWTH", currency: "EUR", kind: "trial", id: "plan_FcakW16I6Kvfx" },
  // Yearly, 2 months free, pounds only (2026-12-07, scripts/create-zeen-yearly-whop-plans.mjs).
  { plan: "STARTER", currency: "GBP", kind: "trial", yearly: true, id: "plan_3dubaZPmsiZQG" },
  { plan: "GROWTH", currency: "GBP", kind: "trial", yearly: true, id: "plan_5pGn44F3eQFYH" },
  { plan: "GROWTH", currency: "GBP", kind: "upgrade", id: "plan_f4Oz65EVZp1nj" },
  { plan: "GROWTH", currency: "USD", kind: "upgrade", id: "plan_Ibrf2UC5Gq0ms" },
  { plan: "GROWTH", currency: "EUR", kind: "upgrade", id: "plan_JmqXRUB48yG6n" },
  // The country pages (2026-12-24, scripts/create-zeen-country-whop-plans.mjs).
  { plan: "STARTER", currency: "AED", kind: "trial", id: "plan_sFSLwwtIkJGGM" },
  { plan: "GROWTH", currency: "AED", kind: "trial", id: "plan_v7VZRl8kCCoYm" },
  { plan: "STARTER", currency: "CAD", kind: "trial", id: "plan_FsNvJiRoOrzVl" },
  { plan: "GROWTH", currency: "CAD", kind: "trial", id: "plan_AGVNCNpvKmqds" },
  { plan: "STARTER", currency: "SAR", kind: "trial", id: "plan_Djtj59BWNDvOd" },
  { plan: "GROWTH", currency: "SAR", kind: "trial", id: "plan_5HhEi8qFAvtDN" },
  { plan: "STARTER", currency: "AED", kind: "trial", yearly: true, id: "plan_bRJGviuPzf5Bo" },
  { plan: "GROWTH", currency: "AED", kind: "trial", yearly: true, id: "plan_52h5lsX2WM0wt" },
  { plan: "STARTER", currency: "CAD", kind: "trial", yearly: true, id: "plan_jxHHeAm5CC08s" },
  { plan: "GROWTH", currency: "CAD", kind: "trial", yearly: true, id: "plan_B2vyWdiPxhSx9" },
  { plan: "STARTER", currency: "EUR", kind: "trial", yearly: true, id: "plan_JSxta9i8lH1Oc" },
  { plan: "GROWTH", currency: "EUR", kind: "trial", yearly: true, id: "plan_Ii3itTRBfOnjn" },
  { plan: "STARTER", currency: "SAR", kind: "trial", yearly: true, id: "plan_yRUG0ljshiUFb" },
  { plan: "GROWTH", currency: "SAR", kind: "trial", yearly: true, id: "plan_jJzROZEkmgFkj" },
  { plan: "STARTER", currency: "USD", kind: "trial", yearly: true, id: "plan_kp99f5jid0AQB" },
  { plan: "GROWTH", currency: "USD", kind: "trial", yearly: true, id: "plan_N0H5vWbTi8gIU" },
  { plan: "GROWTH", currency: "AED", kind: "upgrade", id: "plan_RqkMAvnbJAKSQ" },
  { plan: "GROWTH", currency: "CAD", kind: "upgrade", id: "plan_52mfsCq2PS3D2" },
  { plan: "GROWTH", currency: "SAR", kind: "upgrade", id: "plan_mj1imiTKfxB5Q" },
  { plan: "STARTER", currency: "SEK", kind: "trial", id: "plan_LwFqJmPlojcRz" },
  { plan: "GROWTH", currency: "SEK", kind: "trial", id: "plan_CQFb1gZknbYkN" },
  { plan: "STARTER", currency: "SEK", kind: "trial", yearly: true, id: "plan_ljbqG8lAuHmn4" },
  { plan: "GROWTH", currency: "SEK", kind: "trial", yearly: true, id: "plan_qiwj2avbDVxK7" },
  { plan: "GROWTH", currency: "SEK", kind: "upgrade", id: "plan_cOKWon5Dz2JBZ" },
  // Zeen Solo, sold through partners only: never link it from a public page (2026-12-31, scripts/create-zeen-solo-whop-plan.mjs).
  { plan: "SOLO", currency: "USD", kind: "trial", id: "plan_V031TUo7PQLcU" },
  { plan: "SOLO", currency: "USD", kind: "trial", yearly: true, id: "plan_9r3cYVe4qf63M" },
];

/** One-time plans for a pack of 500 extra replies. */
export const ZEEN_PACK_PLAN_IDS: Record<SoldCurrency, string> = { GBP: "plan_fj88bUWGD1w5w", USD: "plan_qtodRIChIGVHU", EUR: "plan_PTPF0r7ZYtoWG", CAD: "plan_3afty01C8VBGo", AED: "plan_Q3KEjO02MX9DB", SAR: "plan_Erem3FUp6UGtY", SEK: "plan_WadS29Koemgj2" };

export const zeenWhopPlan = (planId: string | null | undefined): ZeenWhopPlan | null => (planId ? (ZEEN_WHOP_PLANS.find((p) => p.id === planId) ?? null) : null);
export const zeenUpgradePlanId = (currency: SoldCurrency): string => ZEEN_WHOP_PLANS.find((p) => p.kind === "upgrade" && p.currency === currency)?.id ?? "";
