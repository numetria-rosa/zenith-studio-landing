import { describe, expect, it } from "vitest";
import { handoffCategory } from "./handoff-category";
import { BOOKING_READY_REASON, TECHNICAL_PROBLEM_REASON, plainHandoffReason } from "./reasons";

describe("handoffCategory", () => {
  it.each([
    ["the customer is making a complaint", "complaint"],
    ["the customer raised a payment or refund problem", "payment"],
    ["the customer described an emergency", "emergency"],
    ["the customer asked to speak to a person", "person"],
    ["the customer wants to cancel or change a booking", "cancellation"],
    ["the customer asked about visas or immigration, which the assistant doesn't advise on", "visa"],
    ["the customer asked a religious ruling question, which the assistant doesn't answer", "visa"],
    ["customer sent what looks like a passport or card number", "documents"],
    ["customer sent a photo, document or video", "documents"],
    [BOOKING_READY_REASON, "booking"],
    ["manual takeover", "team"],
    ["staff replied via the WhatsApp Business app", "team"],
    [TECHNICAL_PROBLEM_REASON, "technical"],
    ["the answer isn't in your knowledge base", "knowledge"],
    ["the answer needed a price, date or number that isn't in your knowledge base", "knowledge"],
    ["customer opted out", "other"],
    [null, "other"],
  ])("%s -> %s", (reason, expected) => expect(handoffCategory(reason)).toBe(expected));

  it("covers every reason the checks can produce", () => {
    expect(handoffCategory(plainHandoffReason(null, [{ guard: "grounding", detail: "" }]))).toBe("knowledge");
    expect(handoffCategory(plainHandoffReason(null, [{ guard: "length", detail: "" }]))).toBe("knowledge");
    expect(handoffCategory(plainHandoffReason(null, []))).toBe("knowledge");
  });
});
