import { describe, expect, it, vi } from "vitest";

const holder = vi.hoisted(() => ({ agencyId: null as string | null, wrote: false }));
vi.mock("@/lib/db", () => ({
  db: { waWhatsAppAccount: { findUnique: async () => (holder.agencyId ? { agencyId: holder.agencyId } : null), upsert: async () => void (holder.wrote = true) } },
}));
vi.mock("@/lib/whatsapp-umrah/inbound", () => ({ META_TOKEN_ENV: "X" }));

import { NUMBER_IN_USE, assertNumberFree, saveWhatsAppConnection } from "./connect";

describe("connecting a number", () => {
  it("is refused in plain words when another dashboard holds it, before anything is sent to Meta or saved", async () => {
    holder.agencyId = "other";
    await expect(saveWhatsAppConnection({ agencyId: "a1", wabaId: "1", phoneNumberId: "2", displayPhoneNumber: null, accessToken: "t", method: "MANUAL", actorUserId: null })).rejects.toThrow(NUMBER_IN_USE);
    expect(holder.wrote).toBe(false);
  });
  it("is allowed when the number is free, or already this agency's (a reconnect)", async () => {
    for (const id of [null, "a1"]) {
      holder.agencyId = id;
      await expect(assertNumberFree("a1", "2")).resolves.toBeUndefined();
    }
  });
});
