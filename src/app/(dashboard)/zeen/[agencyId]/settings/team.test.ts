import { beforeEach, describe, expect, it, vi } from "vitest";

/* Seats: Starter has 1 (the owner), Agency Pro has 3. Only the owner invites or removes. Fake database, nothing real is touched. */

const s = vi.hoisted(() => ({
  plan: "PRO" as string,
  role: "OWNER" as string,
  members: [] as { id: string; userId: string; role: string }[],
  users: [] as { id: string; email: string; passwordEnc: string | null }[],
  unassigned: 0,
}));

vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("@/lib/whop", () => ({ getWhopClient: () => ({}) }));
vi.mock("@/lib/outreach-mail", () => ({ sendPlainEmail: async () => {} }));
vi.mock("@/lib/password-reset", () => ({ createPasswordResetToken: async () => ({ token: "t" }) }));
vi.mock("@/lib/whatsapp-umrah/audit", () => ({ logWaAuditEvent: async () => {} }));
vi.mock("@/lib/zeen/checkout", () => ({ createZeenUpgradeCheckout: async () => ({}) }));
vi.mock("@/lib/whatsapp-umrah/extra-replies", () => ({ createExtraRepliesCheckout: async () => ({}) }));
vi.mock("@/lib/zeen/kb/store", () => ({ agencyCurrency: async () => "GBP" }));
vi.mock("@/lib/zeen/access", () => ({ requireTravelMember: async () => ({ agency: { id: "a1", name: "Test Travel" }, userId: "owner", role: s.role }) }));
vi.mock("@/lib/db", () => {
  const tx = <T>(x: T) => x;
  return {
    db: {
      waMembership: {
        count: async () => s.members.length,
        findFirst: async (q: { where: { userId: string } }) => s.members.find((m) => m.userId === q.where.userId) ?? null,
        create: async (q: { data: { userId: string; role: string } }) => { s.members.push({ id: `m${s.members.length}`, ...q.data }); },
        delete: async (q: { where: { id: string } }) => { s.members = s.members.filter((m) => m.id !== q.where.id); },
      },
      waSubscription: { findUnique: async () => ({ plan: s.plan }) },
      user: {
        findUnique: async (q: { where: { email: string } }) => s.users.find((u) => u.email === q.where.email) ?? null,
        create: async (q: { data: { email: string } }) => { const u = { id: `u${s.users.length}`, email: q.data.email, passwordEnc: null }; s.users.push(u); return u; },
      },
      waAgentSettings: { findUnique: async () => ({ handoffRecipientIds: [] }), updateMany: async () => {} },
      waConversation: { updateMany: async () => { s.unassigned++; } },
      waLead: { updateMany: async () => { s.unassigned++; } },
      $transaction: async (ops: Promise<unknown>[]) => Promise.all(ops.map(tx)),
    },
  };
});

import { inviteTeammateAction, removeTeammateAction } from "./actions";

beforeEach(() => {
  s.plan = "PRO";
  s.role = "OWNER";
  s.members = [{ id: "m0", userId: "owner", role: "OWNER" }];
  s.users = [];
  s.unassigned = 0;
});

describe("team seats", () => {
  it("Agency Pro: the owner plus two teammates fit, the third teammate does not", async () => {
    expect((await inviteTeammateAction("a1", "Ann", "ann@x.com")).ok).toBe(true);
    expect((await inviteTeammateAction("a1", "Ben", "ben@x.com")).ok).toBe(true);
    const r = await inviteTeammateAction("a1", "Cy", "cy@x.com");
    expect(r).toEqual({ ok: false, error: "Your plan has 3 seats and they are all in use." });
    expect(s.members).toHaveLength(3);
  });

  it("Starter: only the owner's seat", async () => {
    s.plan = "STARTER";
    const r = await inviteTeammateAction("a1", "Ann", "ann@x.com");
    expect(r.ok).toBe(false);
    expect(s.members).toHaveLength(1);
  });

  it("a teammate cannot invite or remove", async () => {
    s.role = "AGENT";
    expect((await inviteTeammateAction("a1", "Ann", "ann@x.com")).ok).toBe(false);
    expect((await removeTeammateAction("a1", "owner")).ok).toBe(false);
    expect(s.members).toHaveLength(1);
  });

  it("the same person cannot be added twice", async () => {
    await inviteTeammateAction("a1", "Ann", "ann@x.com");
    expect(await inviteTeammateAction("a1", "Ann", "ann@x.com")).toEqual({ ok: false, error: "They are already on your team." });
  });

  it("removing a teammate frees the seat and unassigns their chats and leads; the owner stays", async () => {
    await inviteTeammateAction("a1", "Ann", "ann@x.com");
    await inviteTeammateAction("a1", "Ben", "ben@x.com");
    expect((await removeTeammateAction("a1", "u0")).ok).toBe(true);
    expect(s.unassigned).toBe(2);
    expect((await inviteTeammateAction("a1", "Cy", "cy@x.com")).ok).toBe(true);
    expect(await removeTeammateAction("a1", "owner")).toEqual({ ok: false, error: "The owner can't be removed." });
  });
});
