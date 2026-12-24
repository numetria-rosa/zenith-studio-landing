import { beforeEach, describe, expect, it, vi } from "vitest";

/* Buying Zeen: what each Whop event does. Plan ids are made up here; the real ones are created in Whop. */

type Sub = { agencyId: string; whopMembershipId: string | null; whopPlanId: string | null; plan: string; status: string; trialEndsAt: Date | null; createdAt: Date };
const db = vi.hoisted(() => ({
  agencies: [] as { id: string; vertical: string; name: string; agentName?: string; languages?: string[] }[],
  owners: [] as { userId: string; agencyId: string }[],
  subs: [] as Sub[],
  packs: [] as { agencyId: string; budgetUsdCents: number; currency: string; whopPaymentId: string }[],
  cancelled: [] as string[],
  mails: [] as { to: string; text: string }[],
  alerts: [] as string[],
  cancelFails: false,
  used: 0,
  usedLastMonth: 0,
}));

vi.mock("@/lib/zeen/whop-ids", () => {
  const plans = [
    { plan: "STARTER", currency: "GBP", kind: "trial", id: "plan_zs_gbp" },
    { plan: "GROWTH", currency: "USD", kind: "trial", id: "plan_zp_usd" },
    { plan: "STARTER", currency: "GBP", kind: "trial", yearly: true, id: "plan_zs_year" },
    { plan: "GROWTH", currency: "GBP", kind: "upgrade", id: "plan_zu_gbp" },
  ];
  return { ZEEN_WHOP_PLANS: plans, ZEEN_PACK_PLAN_IDS: { GBP: "plan_pack_gbp", USD: "", EUR: "" }, zeenWhopPlan: (id: string | null) => plans.find((p) => p.id === id) ?? null, zeenUpgradePlanId: (c: string) => plans.find((p) => p.kind === "upgrade" && p.currency === c)?.id ?? "" };
});
vi.mock("@/lib/db", () => {
  const sub = (agencyId: string) => db.subs.find((s) => s.agencyId === agencyId);
  const withAgency = (s: Sub | undefined) => (s ? { ...s, agency: { vertical: db.agencies.find((a) => a.id === s.agencyId)!.vertical } } : null);
  return {
    db: {
      waSubscription: { findUnique: async (q: { where: { agencyId: string } }) => withAgency(sub(q.where.agencyId)) },
      waAgentSettings: { findUnique: async () => null },
      // This month's counter, and (only asked for by a trial that began last month) last month's.
      waUsageCounter: { findUnique: async (q: { where: { agencyId_periodStart: { periodStart: Date } } }) => ({ aiReplies: q.where.agencyId_periodStart.periodStart.getUTCMonth() === new Date().getUTCMonth() ? db.used : db.usedLastMonth }) },
      waExtraReplies: { aggregate: async () => ({ _sum: { remaining: null } }) },
      waPromptRun: { aggregate: async () => ({ _sum: { costEstimateCents: 0 } }) },
      waAgency: { findUnique: async (q: { where: { id: string } }) => ({ subscription: sub(q.where.id) }) },
      // (the purchase transaction has its own fake, `tx`, below)
    },
  };
});
vi.mock("@/lib/whop", () => ({ getWhopClient: () => ({ memberships: { cancel: async (id: string) => { if (db.cancelFails) throw new Error("no"); db.cancelled.push(id); } } }) }));
vi.mock("@/lib/password-reset", () => ({ createPasswordResetToken: async () => ({ userId: "u1", token: "tok123" }) }));
vi.mock("@/lib/outreach-mail", () => ({ sendPlainEmail: async (to: string, _s: string, text: string) => void db.mails.push({ to, text }), sendAdminAlert: async (subject: string) => void db.alerts.push(subject) }));
vi.mock("@/lib/whatsapp-umrah/live", () => ({ syncAgencyLive: async () => false }));

import { currencyForWhopPlanId, marketForWhopPlanId, moneyTaken, provisionWaAgency, waPlanForWhopPlanId } from "@/lib/whatsapp-umrah/whop-plans";
import { withinCap } from "@/lib/whatsapp-umrah/entitlements";
import { extraPackOffer, recordExtraRepliesPayment } from "@/lib/whatsapp-umrah/extra-replies";
import { billingFor } from "./billing";
import { afterZeenPurchase, upgradeAgencyIdFrom, upgradeMetadata } from "./purchase";

const tx = {
  waSubscription: {
    findUnique: async (q: { where: { whopMembershipId: string } }) => db.subs.find((s) => s.whopMembershipId === q.where.whopMembershipId) ?? null,
    update: async (q: { where: { agencyId: string }; data: Partial<Sub> }) => void Object.assign(db.subs.find((s) => s.agencyId === q.where.agencyId)!, q.data),
    upsert: async (q: { where: { agencyId: string }; update: Partial<Sub> }) => void Object.assign(db.subs.find((s) => s.agencyId === q.where.agencyId)!, q.update),
  },
  waMembership: {
    findFirst: async (q: { where: { userId: string } }) => {
      const o = db.owners.filter((o) => o.userId === q.where.userId && db.agencies.find((a) => a.id === o.agencyId)!.vertical === "travel").pop();
      return o ? { agency: { id: o.agencyId, subscription: db.subs.find((s) => s.agencyId === o.agencyId) ?? null } } : null;
    },
  },
  waAgency: {
    findFirst: async (q: { where: { id: string; vertical: string } }) => (db.agencies.some((a) => a.id === q.where.id && a.vertical === q.where.vertical) ? { id: q.where.id, subscription: db.subs.find((s) => s.agencyId === q.where.id) ?? null } : null),
    findUnique: async (q: { where: { id: string } }) => db.agencies.find((a) => a.id === q.where.id) ?? null,
    create: async ({ data }: { data: { name: string; vertical?: string; agentSettings?: { create: { agentName: string; languagesEnabled: string[] } }; memberships: { create: { userId: string } }; subscription: { create: Omit<Sub, "agencyId" | "createdAt"> } } }) => {
      const id = `a${db.agencies.length + 1}`;
      db.agencies.push({ id, name: data.name, vertical: data.vertical ?? "umrah", agentName: data.agentSettings?.create.agentName, languages: data.agentSettings?.create.languagesEnabled });
      db.owners.push({ userId: data.memberships.create.userId, agencyId: id });
      db.subs.push({ agencyId: id, createdAt: new Date(), ...data.subscription.create });
      return { id };
    },
  },
  waExtraReplies: { findUnique: async () => null, create: async ({ data }: { data: (typeof db.packs)[number] }) => void db.packs.push(data) },
} as never;

const buy = (over: Record<string, unknown> = {}) => {
  const params = { userId: "u1", userName: "Sam", userEmail: "sam@example.com", whopMembershipId: "mem_1", whopPlanId: "plan_zs_gbp", ...over } as { whopPlanId: string } & Record<string, unknown>;
  const match = waPlanForWhopPlanId(params.whopPlanId)!;
  return provisionWaAgency(tx, { ...params, plan: match.plan, foundingOffer: match.foundingOffer, vertical: match.vertical } as never);
};

beforeEach(() => Object.assign(db, { agencies: [], owners: [], subs: [], packs: [], cancelled: [], mails: [], alerts: [], cancelFails: false, used: 0, usedLastMonth: 0 }));

describe("Zeen's plan ids", () => {
  it("are travel plans with their own currency and market", () => {
    expect(waPlanForWhopPlanId("plan_zp_usd")).toEqual({ plan: "GROWTH", foundingOffer: false, vertical: "travel" });
    expect([currencyForWhopPlanId("plan_zp_usd"), marketForWhopPlanId("plan_zs_gbp")?.market]).toEqual(["USD", "UK"]);
    expect(waPlanForWhopPlanId("plan_unknown")).toBeNull();
  });
});

describe("a first purchase", () => {
  it("on a free trial creates a travel agency called by Zeen, limited to the trial", async () => {
    const r = await buy({ trialing: true });
    expect(r).toMatchObject({ isNew: true, agencyId: "a1" });
    expect(db.agencies[0]).toMatchObject({ vertical: "travel", agentName: "Zeen" });
    // All ten languages from the start, as the public page offers.
    expect(db.agencies[0]!.languages).toEqual(["en", "fr", "es", "ar", "de", "it", "pt", "tr", "sv", "ur"]);
    expect(db.subs[0]!.trialEndsAt!.getTime()).toBeGreaterThan(Date.now() + 2.9 * 86_400_000);
    expect(await withinCap("a1")).toMatchObject({ cap: 20, budgetUsdCents: 31.25 });
    db.used = 20;
    expect(await withinCap("a1")).toMatchObject({ withinCap: false, limit: "replies" });
  });
  it("keeps one allowance of 20 when the trial runs into a new month", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      vi.setSystemTime(new Date("2026-11-30T12:00:00Z"));
      await buy({ trialing: true });
      vi.setSystemTime(new Date("2026-12-01T12:00:00Z"));
      Object.assign(db, { usedLastMonth: 15, used: 5 });
      expect(await withinCap("a1")).toMatchObject({ used: 20, withinCap: false, limit: "replies" });
    } finally {
      vi.useRealTimers();
    }
  });
  it("stays on trial through a payment of nothing and the second event, until money is taken", async () => {
    await buy({ trialing: true });
    expect((await buy({ trialing: true, paid: false })).isNew).toBe(false);
    expect(db.subs[0]!.trialEndsAt).not.toBeNull();
    await buy({ paid: true });
    expect(db.subs[0]!.trialEndsAt).toBeNull();
    expect(await withinCap("a1")).toMatchObject({ cap: 1000 });
    expect(db.agencies).toHaveLength(1);
  });
  it("starts on the trial limit even when Whop only says active and sends no payment at all", async () => {
    await buy({ trialing: false });
    expect(await withinCap("a1")).toMatchObject({ cap: 20 });
  });
  it.each([["the payment arrives second", [{ trialing: false }, { trialing: false, paid: true }]], ["the payment arrives first", [{ trialing: false, paid: true }, { trialing: false }]]])("gives the full plan to someone charged straight away when %s", async (_n, events) => {
    for (const e of events) await buy(e);
    expect(db.subs[0]!.trialEndsAt).toBeNull();
    expect(await withinCap("a1")).toMatchObject({ cap: 1000 });
  });
  it("leaves the upgrade plan, which has no trial, as it was", async () => {
    await buy({ paid: true });
    await buy({ whopMembershipId: "mem_2", whopPlanId: "plan_zu_gbp", trialing: false, upgradeAgencyId: "a1" });
    expect(db.subs[0]).toMatchObject({ plan: "GROWTH", trialEndsAt: null });
  });
  it("counts money as taken only from the final total", () => {
    expect([{ total: 0, subtotal: 39 }, { total: 0, subtotal: 0 }, { total: null, subtotal: null }, {}].map(moneyTaken)).toEqual([false, false, false, false]);
    expect([{ total: 39, subtotal: 39 }, { total: 31.2, subtotal: 0 }, { total: null, subtotal: 39 }].map(moneyTaken)).toEqual([true, true, true]);
  });
  it("reads the money objects the newer Whop webhook version sends, as seen in a real sandbox trial", () => {
    const zero = { amount: "0.00", currency: "usd", decimals: 2, display_decimals: 2 };
    expect([{ total: zero, subtotal: zero }, { total: zero, subtotal: { ...zero, amount: "39.00" } }].map(moneyTaken)).toEqual([false, false]);
    expect([{ total: { ...zero, amount: "39.00" }, subtotal: zero }, { total: null, subtotal: { ...zero, amount: "31.20" } }].map(moneyTaken)).toEqual([true, true]);
  });
  it("is a trial when the membership arrives first as active and the payment of nothing follows", async () => {
    await buy({ trialing: false });
    await buy({ trialing: true, paid: false });
    expect(await withinCap("a1")).toMatchObject({ cap: 20 });
  });
  it("does not turn an older subscription into a trial over a payment of nothing", async () => {
    await buy({ paid: true });
    await buy({ trialing: true, paid: false });
    expect(db.subs[0]!.trialEndsAt).toBeNull();
  });
  it("paid straight away (Whop refused a second trial) has no trial", async () => {
    await buy({ trialing: false, paid: true });
    expect(db.subs[0]!.trialEndsAt).toBeNull();
  });
  it("of the Umrah plan is untouched", async () => {
    process.env.WHATSAPP_UMRAH_STARTER_PLAN_ID = "plan_umrah";
    await buy({ whopPlanId: "plan_umrah", trialing: true });
    expect(db.agencies[0]).toMatchObject({ vertical: "umrah", agentName: undefined });
    expect(db.subs[0]!.trialEndsAt).toBeNull();
  });
});

describe("buying again", () => {
  it("upgrades the same agency and hands back the old subscription to cancel", async () => {
    await buy({ paid: true });
    const r = await buy({ whopMembershipId: "mem_2", whopPlanId: "plan_zu_gbp", paid: true, upgradeAgencyId: "a1" });
    expect(r).toEqual({ isNew: false, agencyId: "a1", replacedMembershipId: "mem_1" });
    expect(db.agencies).toHaveLength(1);
    expect(db.subs[0]).toMatchObject({ plan: "GROWTH", whopMembershipId: "mem_2", trialEndsAt: null });
  });
  it("after cancelling brings the agency back, with nothing old to cancel", async () => {
    await buy({ paid: true });
    db.subs[0]!.status = "CANCELLED";
    expect(await buy({ whopMembershipId: "mem_2", paid: true })).toEqual({ isNew: false, agencyId: "a1" });
    expect(db.subs[0]!.status).toBe("ACTIVE");
  });
  it("with another email at checkout still upgrades the right agency, instead of billing twice", async () => {
    await buy({ paid: true });
    const r = await buy({ userId: "other-email", whopMembershipId: "mem_2", whopPlanId: "plan_zu_gbp", paid: true, upgradeAgencyId: "a1" });
    expect(r).toEqual({ isNew: false, agencyId: "a1", replacedMembershipId: "mem_1" });
    expect(db.agencies).toHaveLength(1);
  });
  it("by a stranger, with no signed agency, gets their own agency and touches nobody else's", async () => {
    await buy({ paid: true });
    expect(await buy({ userId: "stranger", whopMembershipId: "mem_9", paid: true })).toMatchObject({ isNew: true, agencyId: "a2" });
    expect(db.subs[0]!.whopMembershipId).toBe("mem_1");
  });
  it("believes only an agency id this server signed", () => {
    process.env.WHOP_WEBHOOK_SECRET = "test-secret";
    const good = upgradeMetadata("a1");
    expect(upgradeAgencyIdFrom(good)).toBe("a1");
    for (const forged of [{ zeenAgencyId: "a1" }, { zeenAgencyId: "a2", zeenSig: good.zeenSig }, { zeenAgencyId: "a1", zeenSig: "00" }, { zeenAgencyId: 5, zeenSig: good.zeenSig }, null]) expect(upgradeAgencyIdFrom(forged)).toBeNull();
  });
});

describe("after the purchase is saved", () => {
  const purchase = { email: "sam@example.com", name: "Sam", agencyId: "a1", isNew: true };
  it("emails a new owner a set-password link", async () => {
    await afterZeenPurchase(purchase);
    expect(db.mails[0]).toMatchObject({ to: "sam@example.com" });
    expect(db.mails[0]!.text).toContain("/sign-in/reset?token=tok123");
    expect(db.alerts).toEqual(["New Zeen travel agency"]);
  });
  it("cancels the replaced subscription, without a second welcome", async () => {
    await afterZeenPurchase({ ...purchase, isNew: false, replacedMembershipId: "mem_1" });
    expect([db.cancelled, db.mails]).toEqual([["mem_1"], []]);
  });
  it("tells us to cancel by hand if that fails, so nobody is billed twice unnoticed", async () => {
    db.cancelFails = true;
    await afterZeenPurchase({ ...purchase, isNew: false, replacedMembershipId: "mem_1" });
    expect(db.alerts).toEqual(["Zeen: cancel an old subscription by hand"]);
  });
});

describe("extra replies for Zeen", () => {
  const paid = (amount: number) => ({ id: "pay_x", metadata: { kind: "wa_extra_replies", agencyId: "a1", currency: "GBP" }, currency: "gbp", subtotal: amount });
  beforeEach(async () => { vi.spyOn(console, "error").mockImplementation(() => {}); await buy({ paid: true }); });
  it("cost GBP 15, not the Umrah price", async () => {
    expect(await extraPackOffer("a1")).toMatchObject({ currency: "GBP", price: 15, vertical: "travel" });
    expect(await recordExtraRepliesPayment(tx, paid(6))).toBe("rejected");
    expect(await recordExtraRepliesPayment(tx, paid(15))).toBe("recorded");
    expect(db.packs[0]).toMatchObject({ agencyId: "a1", budgetUsdCents: 500 });
  });
});

describe("what Settings shows", () => {
  const sub = { plan: "STARTER" as const, status: "ACTIVE" as const, whopMembershipId: "mem_1", whopPlanId: "plan_zs_gbp", trialEndsAt: null };
  it("offers a paid Starter an upgrade and more replies", () => {
    expect(billingFor(sub, "GBP")).toMatchObject({ planName: "Zeen Starter", price: "£39", packPrice: "£15", upgrade: "£79 a month", trialNote: null });
  });
  it("shows a yearly payer the yearly price and no monthly upgrade", () => {
    expect(billingFor({ ...sub, whopPlanId: "plan_zs_year" }, "GBP")).toMatchObject({ price: "£390", yearly: true, upgrade: null, packPrice: "£15" });
  });
  it("on trial offers the upgrade but no packs, and says the limit", () => {
    const b = billingFor({ ...sub, trialEndsAt: new Date("2026-12-04T10:00:00Z") }, "EUR");
    expect(b).toMatchObject({ statusLabel: "Free trial", packPrice: null, upgrade: "€89 a month" });
    expect(b.trialNote).toContain("20 AI replies");
    expect(b.trialNote).toContain("4 December");
  });
  it("offers nothing to buy when cancelled, and no upgrade on Pro", () => {
    expect(billingFor({ ...sub, status: "CANCELLED" }, "GBP")).toMatchObject({ packPrice: null, upgrade: null, canCancel: false });
    expect(billingFor({ ...sub, plan: "GROWTH" }, "USD")).toMatchObject({ planName: "Zeen Agency Pro", price: "$99", upgrade: null });
  });
});
