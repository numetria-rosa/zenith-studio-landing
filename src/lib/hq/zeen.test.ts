import { describe, expect, it, vi } from "vitest";
vi.mock("@/lib/db", () => ({ db: {} }));
import { zeenAttention, zeenNextStep, zeenState } from "./zeen";

const now = new Date("2026-12-29T12:00:00Z");
const inHours = (h: number) => new Date(now.getTime() + h * 3_600_000);
const sub = (o = {}) => ({ status: "ACTIVE", trialEndsAt: null, whopMembershipId: "mem_1", ...o });

describe("Zeen in the admin", () => {
  it("tells a trial from a paying agency, and never calls an unpaid one paying", () => {
    expect(zeenState(sub(), now).key).toBe("paying");
    expect(zeenState(sub({ trialEndsAt: inHours(30) }), now)).toEqual({ key: "trial", label: "Trial, 30 h left" });
    expect(zeenState(sub({ trialEndsAt: inHours(-2) }), now).key).toBe("trial_over");
    expect(zeenState(sub({ whopMembershipId: null }), now).key).toBe("unpaid");
    expect(zeenState(sub({ status: "PAST_DUE" }), now).key).toBe("past_due");
    expect(zeenState(sub({ status: "CANCELLED", trialEndsAt: inHours(10) }), now).key).toBe("cancelled");
    expect(zeenState(null, now).key).toBe("unpaid");
  });
  it("names the first thing missing in the setup", () => {
    const a = { trips: 3, whatsapp: "CONNECTED", status: "LIVE", agentPausedAt: null, askedForHelp: false };
    expect(zeenNextStep(a)).toBeNull();
    expect(zeenNextStep({ ...a, trips: 0, whatsapp: null })).toBe("Add their trips");
    expect(zeenNextStep({ ...a, whatsapp: "PENDING" })).toBe("Connect their WhatsApp number");
    expect(zeenNextStep({ ...a, whatsapp: null, askedForHelp: true })).toMatch(/^Asked you/);
    expect(zeenNextStep({ ...a, agentPausedAt: now })).toMatch(/Switched off/);
  });
  it("puts unanswered requests, failed payments and stuck setups in the queue, and nothing for an agency that is fine", () => {
    const fine = { name: "Fine", state: zeenState(sub(), now), nextStep: null, createdAt: inHours(-100), trialEndsAt: null, usage: { limit: null } };
    const request = { id: "r", agencyName: "Big", name: "Sam", status: "NEW", createdAt: inHours(-30) };
    expect(zeenAttention([fine], [{ ...request, status: "CONTACTED" }], now)).toEqual([]);
    const items = zeenAttention([{ ...fine, name: "Late", state: zeenState(sub({ status: "PAST_DUE" }), now) }, { ...fine, name: "Stuck", nextStep: "Add their trips" }, { ...fine, name: "New", nextStep: "Add their trips", createdAt: inHours(-2) }], [request], now);
    expect(items.map((i) => [i.severity, i.title])).toEqual([
      ["red", "Zeen Business request · Big"],
      ["red", "Zeen payment failed · Late"],
      ["amber", "Zeen setup is stuck · Stuck"],
    ]);
  });
});
