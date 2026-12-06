import { describe, expect, it } from "vitest";
import { withLegacyFields } from "./whop-payload";

describe("withLegacyFields", () => {
  it("leaves the old object shape alone", () => {
    const old = { id: "pay_1", plan: { id: "plan_a" }, membership: { id: "mem_1" }, user: { id: "user_1", email: "a@b.co", name: "A" }, total: 0 };
    expect(withLegacyFields(old)).toEqual({ ...old, product: null });
  });

  it("reads the flat payment sent on 2026-12-05 (sandbox, api_version_date 2026-11-20)", () => {
    const p = withLegacyFields({
      id: "pay_wEf19oGh9BWK22", membership_id: "mem_0wMnCpaaafRrTH", product_id: "prod_1", variant_id: "plan_V7owZJzly0HfH",
      customer_email: "x@x.com", user: { id: "user_i5PrMyTBXsey2", name: "Z" }, billing_reason: "subscription_cycle", total: { amount: "39.00", currency: "usd" },
      line_items: [{ variant_id: "plan_V7owZJzly0HfH" }],
    }) as unknown as { plan: { id: string }; membership: { id: string }; user: { id: string; email: string; name: string }; product: { id: string } };
    expect(p.plan.id).toBe("plan_V7owZJzly0HfH");
    expect(p.membership.id).toBe("mem_0wMnCpaaafRrTH");
    expect(p.product.id).toBe("prod_1");
    expect(p.user).toMatchObject({ id: "user_i5PrMyTBXsey2", email: "x@x.com", name: "Z" });
  });

  it("reads the flat membership event: plan from variant_id, user from user_id, no email", () => {
    const m = withLegacyFields({ id: "mem_0wMnCpaaafRrTH", status: "trialing", variant_id: "plan_V7owZJzly0HfH", user_id: "user_i5PrMyTBXsey2", product_id: "prod_1" }) as unknown as { plan: { id: string }; user: { id: string; email: string | null }; membership: unknown };
    expect(m.plan.id).toBe("plan_V7owZJzly0HfH");
    expect(m.user).toMatchObject({ id: "user_i5PrMyTBXsey2", email: null });
    expect(m.membership).toBeNull();
  });
});
