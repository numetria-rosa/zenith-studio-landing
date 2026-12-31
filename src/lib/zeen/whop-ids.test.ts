import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { currencyForWhopPlanId, waPlanForWhopPlanId } from "@/lib/whatsapp-umrah/whop-plans";
import { SOLD_CURRENCIES } from "./plans";
import { ZEEN_PACK_PLAN_IDS, ZEEN_WHOP_PLANS, zeenUpgradePlanId } from "./whop-ids";

/* The real ids from Whop: each must be present, used once, and read as the right plan and currency. */
describe("Zeen's Whop plan ids", () => {
  const ids = [...ZEEN_WHOP_PLANS.map((p) => p.id), ...Object.values(ZEEN_PACK_PLAN_IDS)];
  it("are all filled in and never repeated", () => {
    expect(ids).toHaveLength(44);
    expect(ids.every((id) => /^plan_[A-Za-z0-9]{10,}$/.test(id))).toBe(true);
    expect(new Set(ids).size).toBe(44);
  });
  it("sell each tier in each currency, with an upgrade for each currency", () => {
    for (const p of ZEEN_WHOP_PLANS) {
      expect(waPlanForWhopPlanId(p.id)).toEqual({ plan: p.plan, foundingOffer: false, vertical: "travel" });
      expect(currencyForWhopPlanId(p.id)).toBe(p.currency);
    }
    for (const c of SOLD_CURRENCIES) expect(zeenUpgradePlanId(c)).not.toBe("");
  });
  it("sell both tiers monthly and yearly in every currency", () => {
    for (const currency of SOLD_CURRENCIES) for (const plan of ["STARTER", "GROWTH"]) for (const yearly of [undefined, true]) expect(ZEEN_WHOP_PLANS.filter((p) => p.plan === plan && p.currency === currency && p.kind === "trial" && p.yearly === yearly), `${plan} ${currency} ${yearly}`).toHaveLength(1);
  });
  it("sell Solo in dollars only, and never on a public page (partners only)", () => {
    const solo = ZEEN_WHOP_PLANS.filter((p) => p.plan === "SOLO");
    expect(solo.map((p) => [p.currency, p.kind, !!p.yearly])).toEqual([["USD", "trial", false], ["USD", "trial", true]]);
    const made = JSON.parse(readFileSync("scripts/zeen-pages/solo-whop.json", "utf8")) as { plans: Record<string, string>; links: Record<string, string> };
    expect(Object.values(made.plans).sort()).toEqual(solo.map((p) => p.id).sort());
    const secrets = [...Object.values(made.plans), ...Object.values(made.links)];
    const pages = readdirSync("public/demos", { recursive: true, encoding: "utf8" }).filter((f) => f.endsWith(".html"));
    expect(pages.length).toBeGreaterThan(5);
    for (const f of pages) { const html = readFileSync(`public/demos/${f}`, "utf8"); for (const x of secrets) expect(html.includes(x), f).toBe(false); }
  });
  it("never treat a reply pack as a subscription", () => {
    for (const id of Object.values(ZEEN_PACK_PLAN_IDS)) expect(waPlanForWhopPlanId(id)).toBeNull();
  });
});
