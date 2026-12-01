import { Prisma } from "@prisma/client";
import { beforeEach, describe, expect, it, vi } from "vitest";

/* Which database clashes count as "already handled". Getting this wrong loses a payment: Whop never resends after a 200. */
const state = vi.hoisted(() => ({ saved: false, error: null as unknown }));
vi.mock("@/lib/whop", () => ({ getWhopClient: () => ({ webhooks: { unwrap: () => ({ id: "msg_1", type: "payment.succeeded", data: {} }) } }) }));
vi.mock("@/lib/db", () => ({ db: { $transaction: async () => { throw state.error; }, webhookEvent: { findUnique: async () => (state.saved ? { id: "msg_1" } : null) } } }));

import { POST } from "./route";

const clash = () => new Prisma.PrismaClientKnownRequestError("Unique constraint failed", { code: "P2002", clientVersion: "test" });
const deliver = () => POST(new Request("https://example.test/api/webhooks/whop", { method: "POST", body: "{}" }) as never);

describe("a Whop delivery that fails to save", () => {
  beforeEach(() => { vi.spyOn(console, "error").mockImplementation(() => {}); state.error = clash(); });
  it("is accepted when this same delivery was already saved", async () => {
    state.saved = true;
    expect((await deliver()).status).toBe(200);
  });
  it("is sent again when two events for one purchase collided and this one was rolled back", async () => {
    state.saved = false;
    expect((await deliver()).status).toBe(500);
  });
});
