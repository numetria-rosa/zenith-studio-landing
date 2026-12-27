import { describe, expect, it } from "vitest";
import { dueLabel, hasPlaceholder, isBusinessStatus, replyDueAt, replyText } from "./business-desk";

const due = (iso: string) => replyDueAt(new Date(iso)).toISOString().slice(0, 16);

describe("Zeen Business desk", () => {
  it("counts one business day, never a weekend", () => {
    expect(due("2026-12-28T10:30:00Z")).toBe("2026-12-29T10:30"); // Monday
    expect(due("2027-01-08T15:00:00Z")).toBe("2027-01-11T15:00"); // Friday
    expect(due("2027-01-09T09:00:00Z")).toBe("2027-01-11T17:00"); // Saturday
    expect(due("2027-01-10T23:00:00Z")).toBe("2027-01-11T17:00"); // Sunday
  });
  it("says how long is left, or how late", () => {
    const now = new Date("2026-12-28T10:00:00Z");
    expect(dueLabel(new Date("2026-12-28T15:00:00Z"), now)).toEqual({ text: "Reply within 5 h", late: false });
    expect(dueLabel(new Date("2026-12-28T09:30:00Z"), now)).toEqual({ text: "Reply is 30 min late", late: true });
  });
  it("starts the reply from what they answered, with the links still to paste", () => {
    const r = { agencyName: "Alba Travel", name: "Sam Lee", trips: "16 to 50", whatsapp: "Yes, WhatsApp Business", billing: "Yearly by card" };
    const text = replyText(r);
    expect(text).toContain("Hi Sam,");
    expect(text).toContain("yearly plan:\n[checkout link]");
    expect(hasPlaceholder(text)).toBe(true);
    expect(hasPlaceholder(text.replace("[demo link]", "https://a").replace("[checkout link]", "https://b"))).toBe(false);
    expect(text).not.toMatch(/more than 100 trips|do not have one yet/);
    const other = replyText({ ...r, billing: "Invoice and bank transfer", trips: "More than 100", whatsapp: "Not yet" });
    expect(other).not.toContain("[checkout link]");
    expect(other).toMatch(/more than 100 trips[\s\S]*do not have one yet/);
    // The owner's rule for emails: no dashes of any kind.
    expect(text + other).not.toMatch(/ - |[\u2013\u2014]/);
  });
  it("accepts only its own statuses", () => {
    expect(isBusinessStatus("DEMO_SENT")).toBe(true);
    expect(isBusinessStatus("toString")).toBe(false);
  });
});
