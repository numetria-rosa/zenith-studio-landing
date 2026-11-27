import { describe, expect, it } from "vitest";
import { BlockedWhatsAppProvider, createWhatsAppProvider, realSendsAllowed } from "./index";

describe("real WhatsApp sends", () => {
  it("are off in development, tests and preview deployments", () => {
    expect(realSendsAllowed({ NODE_ENV: "development" })).toBe(false);
    expect(realSendsAllowed({ NODE_ENV: "test" })).toBe(false);
    expect(realSendsAllowed({ NODE_ENV: "production", VERCEL_ENV: "preview" })).toBe(false);
  });
  it("are on in production, or when allowed on purpose", () => {
    expect(realSendsAllowed({ NODE_ENV: "production", VERCEL_ENV: "production" })).toBe(true);
    expect(realSendsAllowed({ NODE_ENV: "production" })).toBe(true);
    expect(realSendsAllowed({ NODE_ENV: "development", WHATSAPP_ALLOW_REAL_SENDS: "1" })).toBe(true);
  });
  it("gives the test run a sender that sends nothing, with unique ids", async () => {
    const p = createWhatsAppProvider("token");
    expect(p).toBeInstanceOf(BlockedWhatsAppProvider);
    const [a, b] = [await p.sendText({ phoneNumberId: "1", to: "2", body: "x" }), await p.sendText({ phoneNumberId: "1", to: "2", body: "x" })];
    expect(a.ok && b.ok && a.waMessageId !== b.waMessageId).toBe(true);
  });
});
