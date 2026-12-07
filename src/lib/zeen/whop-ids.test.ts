import { describe, expect, it } from "vitest";
import { currencyForWhopPlanId, waPlanForWhopPlanId } from "@/lib/whatsapp-umrah/whop-plans";
import { ZEEN_PACK_PLAN_IDS, ZEEN_WHOP_PLANS, zeenUpgradePlanId } from "./whop-ids";

/* The real ids from Whop: each must be present, used once, and read as the right plan and currency. */
describe("Zeen's Whop plan ids", () => {
  const ids = [...ZEEN_WHOP_PLANS.map((p) => p.id), ...Object.values(ZEEN_PACK_PLAN_IDS)];
  it("are all filled in and never repeated", () => {
    expect(ids).toHaveLength(14);
    expect(ids.every((id) => /^plan_[A-Za-z0-9]{10,}$/.test(id))).toBe(true);
    expect(new Set(ids).size).toBe(14);
  });
  it("sell each tier in each currency, with an upgrade for each currency", () => {
    for (const p of ZEEN_WHOP_PLANS) {
      expect(waPlanForWhopPlanId(p.id)).toEqual({ plan: p.plan, foundingOffer: false, vertical: "travel" });
      expect(currencyForWhopPlanId(p.id)).toBe(p.currency);
    }
    for (const c of ["GBP", "USD", "EUR"] as const) expect(zeenUpgradePlanId(c)).not.toBe("");
  });
  it("sell both tiers yearly in pounds", () => {
    expect(ZEEN_WHOP_PLANS.filter((p) => p.yearly).map((p) => `${p.plan} ${p.currency} ${p.kind}`)).toEqual(["STARTER GBP trial", "GROWTH GBP trial"]);
  });
  it("never treat a reply pack as a subscription", () => {
    for (const id of Object.values(ZEEN_PACK_PLAN_IDS)) expect(waPlanForWhopPlanId(id)).toBeNull();
  });
});
