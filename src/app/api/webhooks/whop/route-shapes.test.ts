import { beforeEach, describe, expect, it, vi } from "vitest";

/* The Whop webhook through the real route, for both v1 payload shapes. The flat bodies are the ones Whop's log showed on 2026-12-02
   (membership.activated) and 2026-12-05 (payment.succeeded) for the sandbox endpoint, with the plan id swapped for Zeen Starter (GBP). */

const STARTER_GBP = "plan_fvHXY8eZiWsCC";
const s = vi.hoisted(() => ({ known: null as null | { id: string; email: string; name: string; whopUserId: string | null }, provisioned: [] as Record<string, unknown>[] }));

vi.mock("@/lib/whop", () => ({ getWhopClient: () => ({ webhooks: { unwrap: (raw: string) => JSON.parse(raw) } }) }));
vi.mock("@/lib/db", () => {
  const tx = {
    webhookEvent: { create: async () => ({}) },
    user: {
      findUnique: async (q: { where: { whopUserId?: string; email?: string } }) => (s.known && (q.where.whopUserId === s.known.whopUserId || q.where.email === s.known.email) ? s.known : null),
      create: async (q: { data: { email: string; name?: string; whopUserId?: string } }) => (s.known = { id: "u1", email: q.data.email, name: q.data.name ?? "", whopUserId: q.data.whopUserId ?? null }),
      update: async () => s.known,
      findUniqueOrThrow: async () => ({ ...s.known, passwordEnc: "set" }),
    },
    purchaseClaim: { upsert: async () => ({}) },
  };
  return { db: { $transaction: async (fn: (t: typeof tx) => unknown) => fn(tx), webhookEvent: { findUnique: async () => null } } };
});
vi.mock("@/lib/whatsapp-umrah/whop-plans", async (orig) => ({
  ...(await orig<typeof import("@/lib/whatsapp-umrah/whop-plans")>()),
  provisionWaAgency: async (_tx: unknown, input: Record<string, unknown>) => { s.provisioned.push(input); return { isNew: true, agencyId: "a1", replacedMembershipId: null }; },
}));
vi.mock("@/lib/zeen/purchase", async (orig) => ({ ...(await orig<typeof import("@/lib/zeen/purchase")>()), afterZeenPurchase: async () => {} }));
vi.mock("@/lib/meta-capi", () => ({ sendMetaPurchaseEvent: async () => {} }));
vi.mock("@/lib/outreach-mail", () => ({ sendAdminAlert: async () => {} }));

import { POST } from "./route";

const money = (amount: string) => ({ amount, currency: "usd", decimals: 2, display_decimals: 2 });
const flatPayment = (total: string, reason: string) => ({
  id: "msg_1", type: "payment.succeeded", api_version: "v1", api_version_date: "2026-11-20",
  data: { id: "pay_wEf19oGh9BWK22", billing_reason: reason, customer_email: "x@x.com", member_id: "mber_1", membership_id: "mem_0wMnCpaaafRrTH", metadata: null, product_id: "prod_1", variant_id: STARTER_GBP, line_items: [{ variant_id: STARTER_GBP }], subtotal: money(total), total: money(total), status: "paid", user: { id: "user_i5PrMyTBXsey2", name: "Z", username: "z" } },
});
const flatMembership = (status: string) => ({
  id: "msg_2", type: "membership.activated", api_version: "v1", api_version_date: "2026-11-20",
  data: { id: "mem_0wMnCpaaafRrTH", status, variant_id: STARTER_GBP, user_id: "user_i5PrMyTBXsey2", product_id: "prod_1", member_id: "mber_1", metadata: {} },
});
const deliver = (body: unknown) => POST(new Request("https://example.test/api/webhooks/whop", { method: "POST", body: JSON.stringify(body) }) as never);

beforeEach(() => { s.known = null; s.provisioned = []; vi.spyOn(console, "error").mockImplementation(() => {}); });

describe("Whop webhook, newer flat v1 shape", () => {
  it("the first charge after a trial (39.00, subscription_cycle) provisions as paid, not trialing", async () => {
    expect((await deliver(flatPayment("39.00", "subscription_cycle"))).status).toBe(200);
    expect(s.provisioned).toHaveLength(1);
    expect(s.provisioned[0]).toMatchObject({ whopMembershipId: "mem_0wMnCpaaafRrTH", whopPlanId: STARTER_GBP, plan: "STARTER", vertical: "travel", paid: true, trialing: false, userEmail: "x@x.com" });
  });

  it("the trial start (0.00, subscription_create) provisions as trialing, not paid", async () => {
    expect((await deliver(flatPayment("0.00", "subscription_create"))).status).toBe(200);
    expect(s.provisioned[0]).toMatchObject({ paid: false, trialing: true });
  });

  it("a membership event with no email and an unknown user waits for the payment event", async () => {
    expect((await deliver(flatMembership("trialing"))).status).toBe(200);
    expect(s.provisioned).toHaveLength(0);
  });

  it("a membership event for a user the payment event already created provisions the trial", async () => {
    await deliver(flatPayment("0.00", "subscription_create"));
    s.provisioned = [];
    expect((await deliver(flatMembership("trialing"))).status).toBe(200);
    expect(s.provisioned[0]).toMatchObject({ whopMembershipId: "mem_0wMnCpaaafRrTH", plan: "STARTER", trialing: true });
  });
});

describe("Whop webhook, older object shape (production today)", () => {
  it("still provisions from plan, membership and user objects", async () => {
    const old = { id: "msg_3", type: "payment.succeeded", api_version: "v1", data: { id: "pay_old", billing_reason: "subscription_cycle", plan: { id: STARTER_GBP }, membership: { id: "mem_old" }, user: { id: "user_old", email: "old@x.com", name: "Old" }, total: 39, subtotal: 39, currency: "usd", metadata: null } };
    expect((await deliver(old)).status).toBe(200);
    expect(s.provisioned[0]).toMatchObject({ whopMembershipId: "mem_old", paid: true, trialing: false, userEmail: "old@x.com" });
  });
});
