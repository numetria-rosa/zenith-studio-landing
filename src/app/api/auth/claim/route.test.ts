import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const findUnique = vi.hoisted(() => vi.fn());
vi.mock("@/lib/db", () => ({ db: { purchaseClaim: { findUnique } } }));
vi.mock("@/lib/session", () => ({ createSessionForUser: vi.fn() }));

import { GET } from "./route";

const land = async (query: string) => {
  vi.useFakeTimers();
  const pending = GET(new NextRequest(`https://example.test/api/auth/claim?${query}`));
  await vi.runAllTimersAsync();
  vi.useRealTimers();
  return pending;
};

describe("where a buyer lands when no sign-in claim is found", () => {
  beforeEach(() => findUnique.mockReset().mockResolvedValue(null));

  it("tells a Zeen trial buyer to check their email, and keeps the page's language", async () => {
    const res = await land("product=zeen&lang=fr&status=success&payment_id=pay_1");
    expect(res.headers.get("location")).toBe("https://example.test/sign-in?notice=check_email");
    expect(res.cookies.get("wa_ui_lang")?.value).toBe("fr");
  });

  it("leaves every other product as it was", async () => {
    const res = await land("status=success&payment_id=pay_1");
    expect(res.headers.get("location")).toBe("https://example.test/sign-in?error=claim_expired");
  });
});
