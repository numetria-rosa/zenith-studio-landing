import { describe, expect, it } from "vitest";
import { isWithinBusinessHours, nextOpening } from "./hours";
import { teamBackLine } from "./agent/fixed-replies";

describe("isWithinBusinessHours", () => {
  it("is always open when no hours are configured", () => {
    expect(isWithinBusinessHours(null, "Europe/London", new Date("2026-01-05T03:00:00Z"))).toBe(true); // 3am
  });

  it("is open inside a configured window", () => {
    const hours = { mon: { open: "09:00", close: "17:00" } };
    // 2026-01-05 is a Monday, 12:00 UTC = noon London in January (GMT)
    expect(isWithinBusinessHours(hours, "Europe/London", new Date("2026-01-05T12:00:00Z"))).toBe(true);
  });

  it("is closed outside a configured window on the same day", () => {
    const hours = { mon: { open: "09:00", close: "17:00" } };
    expect(isWithinBusinessHours(hours, "Europe/London", new Date("2026-01-05T20:00:00Z"))).toBe(false); // 8pm
  });

  it("is closed on a day with no entry", () => {
    const hours = { mon: { open: "09:00", close: "17:00" } };
    // 2026-01-04 is a Sunday, not listed
    expect(isWithinBusinessHours(hours, "Europe/London", new Date("2026-01-04T12:00:00Z"))).toBe(false);
  });

  it("is closed on a day explicitly set to null", () => {
    const hours = { mon: { open: "09:00", close: "17:00" }, tue: null };
    expect(isWithinBusinessHours(hours, "Europe/London", new Date("2026-01-06T12:00:00Z"))).toBe(false); // Tuesday
  });
});

describe("when the team is back", () => {
  const hours = { mon: { open: "09:00", close: "18:00" }, tue: { open: "09:00", close: "18:00" }, sat: { open: "10:00", close: "14:00" } };
  const london = "Europe/London";
  it("is null when open now or when no hours are set", () => {
    expect(nextOpening(hours, london, new Date("2026-01-05T12:00:00Z"))).toBeNull(); // Monday noon
    expect(nextOpening(null, london, new Date("2026-01-04T12:00:00Z"))).toBeNull();
  });
  it("finds Monday morning from a Sunday, and the next day after Monday's close", () => {
    expect(nextOpening(hours, london, new Date("2026-01-04T12:00:00Z"))).toMatchObject({ time: "09:00" });
    expect(teamBackLine("en", hours, london, new Date("2026-01-04T12:00:00Z"))).toBe("Our team is back on Monday at 09:00.");
    expect(teamBackLine("en", hours, london, new Date("2026-01-05T20:00:00Z"))).toBe("Our team is back on Tuesday at 09:00."); // Monday 8pm
  });
  it("says opening later today as today's weekday, and skips to Saturday's own hours", () => {
    expect(teamBackLine("en", hours, london, new Date("2026-01-05T06:00:00Z"))).toBe("Our team is back on Monday at 09:00."); // Monday 6am
    expect(teamBackLine("en", hours, london, new Date("2026-01-07T12:00:00Z"))).toBe("Our team is back on Saturday at 10:00."); // Wednesday
  });
  it("names the day in the customer's language and in the agency's timezone", () => {
    expect(teamBackLine("fr", hours, london, new Date("2026-01-04T12:00:00Z"))).toBe("Notre équipe est de retour lundi à 09:00.");
    expect(teamBackLine("de", hours, london, new Date("2026-01-04T12:00:00Z"))).toBe("Unser Team ist am Montag ab 09:00 Uhr wieder da.");
    expect(teamBackLine("en", hours, "Pacific/Auckland", new Date("2026-01-05T08:00:00Z"))).toBe("Our team is back on Tuesday at 09:00."); // 9pm Monday in Auckland, still Monday morning in London
  });
});
