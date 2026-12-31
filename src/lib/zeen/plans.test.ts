import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ plan: "STARTER", live: 0, ownStatus: null as string | null, saved: "" }));
vi.mock("@/lib/db", () => ({
  db: {
    waSubscription: { findUnique: async () => ({ plan: state.plan, agency: { vertical: "travel" } }) },
    waAgentSettings: { findUnique: async () => null },
    waUsageCounter: { findUnique: async () => null },
    waExtraReplies: { aggregate: async () => ({ _sum: { remaining: null } }) },
    waPromptRun: { aggregate: async () => ({ _sum: { costEstimateCents: 0 } }) },
    waKbDocument: {
      findFirst: async () => (state.ownStatus ? { status: state.ownStatus } : null),
      count: async () => state.live,
      create: async (a: { data: { status: string } }) => ((state.saved = a.data.status), { id: "d1" }),
      update: async (a: { data: { status: string } }) => void (state.saved = a.data.status),
    },
    $executeRaw: async () => 0,
  },
}));
vi.mock("@/lib/whatsapp-umrah/kb/ingest", () => ({ ingestDocument: async () => ({ ok: true, chunkCount: 1 }) }));

import { MIN_MARGIN, PLANNING_COST_PER_REPLY_GBP, WHOP_FEE_FIXED_GBP, WHOP_FEE_RATE, EXTRA_PACK_MIN_MARGIN } from "@/lib/whatsapp-umrah/economics";
import { planLimits, withinCap } from "@/lib/whatsapp-umrah/entitlements";
import { saveDoc } from "./kb/store";
import { SOLD_CURRENCIES, ZEEN_PACK_GBP, zeenAiBudgetGbp, zeenPackBudgetGbp, zeenPlan, zeenYearlyPrice } from "./plans";

const fee = (price: number) => price * WHOP_FEE_RATE + WHOP_FEE_FIXED_GBP;
const CURRENCIES = SOLD_CURRENCIES;

describe("Zeen's plans", () => {
  it("are the owner's: replies, seats, live trips and packages, and price", () => {
    expect([zeenPlan("STARTER"), zeenPlan("GROWTH")].map((p) => [p.name, p.replies, p.seats, p.catalogue, p.price.GBP])).toEqual([["Starter", 1000, 1, 15, 39], ["Agency Pro", 2500, 3, 30, 79]]);
  });
  // Agency Pro's floor is the owner's accepted exception (about 77% at GBP 79 with the Haiku 4.5 backup).
  it("Solo is $15 for 150 replies, one seat and five live trips", () => {
    const p = zeenPlan("SOLO");
    expect([p.name, p.replies, p.seats, p.catalogue, p.price.USD, p.smartImport]).toEqual(["Solo", 150, 1, 5, 15, false]);
    expect(p.replies * PLANNING_COST_PER_REPLY_GBP).toBeLessThanOrEqual(p.aiBudget.USD);
    expect(planLimits("travel", "SOLO", "USD").replies).toBe(150);
  });
  it.each([["STARTER", MIN_MARGIN], ["GROWTH", 0.766], ["SOLO", 0.73]] as const)("%s keeps its margin floor even when its whole AI budget is spent, in every currency", (plan, floor) => {
    for (const c of CURRENCIES) {
      const { gbp, infraGbp } = zeenPlan(plan);
      expect((gbp[c] - fee(gbp[c]) - infraGbp - zeenAiBudgetGbp(plan, c)) / gbp[c]).toBeGreaterThanOrEqual(floor);
    }
  });
  // The owner accepted about 79% and 74% for a year in pounds (2 months free); the other currencies keep the same.
  it.each([["STARTER", 0.78], ["GROWTH", 0.735]] as const)("%s keeps its yearly margin floor in every currency", (plan, floor) => {
    for (const c of CURRENCIES) {
      const { gbp, infraGbp, price } = zeenPlan(plan);
      const month = (gbp[c] * zeenYearlyPrice(plan, c)) / price[c] / 12;
      expect((month - month * WHOP_FEE_RATE - WHOP_FEE_FIXED_GBP / 12 - infraGbp - zeenAiBudgetGbp(plan, c)) / month, c).toBeGreaterThanOrEqual(floor);
    }
  });
  it("pause at these monthly AI budgets, in pounds", () => {
    expect(CURRENCIES.map((c) => [zeenAiBudgetGbp("STARTER", c), zeenAiBudgetGbp("GROWTH", c)])).toEqual([[3.5, 11], [3, 9.5], [3.5, 10], [3, 9.5], [3, 9.5], [3, 9.5], [3.5, 10]]);
  });
  it("fit their replies inside the budget in pounds at the planning cost", () => {
    for (const plan of ["STARTER", "GROWTH"] as const) expect(zeenPlan(plan).replies * PLANNING_COST_PER_REPLY_GBP).toBeLessThanOrEqual(zeenAiBudgetGbp(plan, "GBP"));
  });
  it("keep an extra pack above its minimum margin with its budget spent", () => {
    for (const c of CURRENCIES) expect((ZEEN_PACK_GBP[c] - fee(ZEEN_PACK_GBP[c]) - zeenPackBudgetGbp(c)) / ZEEN_PACK_GBP[c]).toBeGreaterThanOrEqual(EXTRA_PACK_MIN_MARGIN);
  });
  it("apply to travel agencies only: Umrah agencies keep theirs", async () => {
    state.plan = "GROWTH";
    expect(await withinCap("a1")).toMatchObject({ cap: 2500, budgetUsdCents: planLimits("travel", "GROWTH", "GBP").budgetUsdCents });
    expect(planLimits("umrah", "GROWTH", "GBP").replies).toBe(3500);
    expect(planLimits(undefined, "STARTER", "GBP").replies).toBe(1000);
  });
});

describe("the limit on live trips and group packages", () => {
  const publish = (over: Partial<Parameters<typeof saveDoc>[0]> = {}) => saveDoc({ agencyId: "a1", kind: "TRIP", title: "Bali", fields: {}, text: "Bali", status: "LIVE", ...over });
  beforeEach(() => Object.assign(state, { plan: "STARTER", live: 0, ownStatus: null, saved: "" }));

  it("lets the last place be filled", async () => {
    state.live = 14;
    expect(await publish()).toMatchObject({ ok: true, status: "LIVE" });
  });
  it("keeps the next one as a draft and says why", async () => {
    state.live = 15;
    const r = await publish({ kind: "GROUP_PACKAGE" });
    expect(r).toMatchObject({ ok: true, status: "DRAFT" });
    expect(r.ok && r.warning).toMatch(/Starter plan allows 15/);
    expect(state.saved).toBe("DRAFT");
  });
  it("allows more on Agency Pro, up to 30", async () => {
    Object.assign(state, { plan: "GROWTH", live: 29 });
    expect(await publish()).toMatchObject({ status: "LIVE" });
    state.live = 30;
    expect(await publish()).toMatchObject({ status: "DRAFT" });
  });
  it("never blocks an edit to something already live, or an FAQ", async () => {
    Object.assign(state, { live: 15, ownStatus: "LIVE" });
    expect(await publish({ id: "d1" })).toMatchObject({ status: "LIVE" });
    state.ownStatus = null;
    expect(await publish({ kind: "FAQ" })).toMatchObject({ status: "LIVE" });
  });
  it("counts a draft being published", async () => {
    Object.assign(state, { live: 15, ownStatus: "DRAFT" });
    expect(await publish({ id: "d1" })).toMatchObject({ status: "DRAFT" });
  });
});
