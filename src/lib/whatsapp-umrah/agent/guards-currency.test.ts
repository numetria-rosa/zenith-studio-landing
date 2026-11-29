import { describe, expect, it } from "vitest";
import { groundingCheck } from "./guards";

const draft = (reply: string) => ({ reply, language: "de" as const, intent: "pricing" as const, leadFields: null, handoffReason: null, confidence: 0.9, kbIdsUsed: ["c1"] });

describe("a price written with the pound sign after the number", () => {
  it("is not rejected for the punctuation after the sign (seen with the real model in German)", () => {
    expect(groundingCheck(draft("Die Anzahlung beträgt 600 £, Restbetrag 2610 £."), "Deposit £600, balance £2610")).toBeNull();
  });
  it("is still rejected when the number is not written anywhere", () => {
    expect(groundingCheck(draft("Die Anzahlung beträgt 975 £, sofort."), "Deposit £600")?.detail).toContain("975");
  });
});
