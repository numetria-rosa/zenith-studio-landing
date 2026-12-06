import { describe, expect, it } from "vitest";
import { asRange, change, computeAnalytics, furthestStage, median, typeShares, type ARow } from "./analytics";
import { cleanAlertPhone, cleanEmail, checkSettings, daysFrom, hoursFrom, hoursSummary, type SettingsState } from "./settings";
import { DEFAULT_RULES } from "./agent-rules";
import { handoffSummary, simHistory, simKnown, testQuestions } from "./simulator";
import { emptyTrip } from "./kb/trip";

const week = daysFrom({ mon: { open: "09:00", close: "18:00" }, tue: { open: "09:00", close: "18:00" }, wed: { open: "09:00", close: "18:00" }, thu: { open: "09:00", close: "18:00" }, fri: { open: "09:00", close: "18:00" }, sat: { open: "10:00", close: "14:00" } });
const good: SettingsState = { agencyName: "Bluewave Travel", tone: "WARM", signOff: true, languages: ["en", "fr"], open247: true, days: week, timezone: "Europe/London", awayMessage: "Back at 9", rules: DEFAULT_RULES, recipients: ["u1", "stranger"], roundRobin: true, retentionMonths: 12, replyLimit: "1,500" };

describe("office hours", () => {
  it("read as the design writes them", () => {
    expect(hoursSummary(week)).toBe("Mon–Fri 09:00–18:00, Sat 10:00–14:00");
    expect(hoursSummary(daysFrom({ mon: { open: "09:00", close: "17:00" }, wed: { open: "09:00", close: "17:00" } }))).toBe("Mon 09:00–17:00, Wed 09:00–17:00");
    expect(hoursSummary(daysFrom(null))).toBe("Not set");
    expect(hoursFrom(daysFrom(null))).toBeNull();
  });
});

describe("saving settings", () => {
  const check = (over: Record<string, unknown>) => checkSettings({ ...good, ...over }, ["u1", "u2"]);
  const error = (over: Record<string, unknown>) => { const r = check(over); return r.ok ? "" : r.error; };
  it("keeps what is valid and drops people who aren't on the team", () => {
    const r = check({});
    expect(r.ok && [r.value.recipients, r.value.replyLimit]).toEqual([["u1"], "1500"]);
  });
  it("refuses a save that would break the agent", () => {
    expect(error({ languages: ["sv"] })).toMatch(/language/);
    expect(error({ open247: false, days: daysFrom(null) })).toMatch(/office hours/);
    expect(error({ days: { ...week, mon: { on: true, open: "18:00", close: "09:00" } } })).toMatch(/Mon/);
    expect(error({ timezone: "Mars/Base" })).toMatch(/time zone/);
    expect(error({ replyLimit: "lots" })).toMatch(/whole number/);
    expect(error({ retentionMonths: 0 })).toMatch(/inactive/);
    expect(error({ rules: { ...DEFAULT_RULES, groupSize: { on: true, min: 0 } } })).toMatch(/group size/);
  });
  it("keeps the agency name to one short line", () => {
    const r = check({ agencyName: "  Bluewave\n  Travel  " });
    expect(r.ok && r.value.agencyName).toBe("Bluewave Travel");
    expect(error({ agencyName: "   " })).toMatch(/agency name/);
    expect(error({ agencyName: "x".repeat(81) })).toMatch(/agency name/);
  });
  it("cleans a teammate's number and email", () => {
    expect(cleanAlertPhone("+44 7700 900123")).toBe("447700900123");
    expect(cleanAlertPhone("07700 900123")).toBeNull();
    expect(cleanEmail("  Mia@Example.CO.uk ")).toBe("mia@example.co.uk");
    expect(cleanEmail("a@b.com, c@d.com")).toBeNull();
    expect(cleanEmail("nope")).toBeNull();
  });
});

describe("the simulator", () => {
  it("never sends a passport number back to the model, and cuts what the browser sends", () => {
    const h = simHistory([...Array.from({ length: 20 }, (_, i) => ({ who: "customer", text: `m${i}` })), { who: "customer", text: "my passport is AB1234567" }, { who: "ai", text: "ok" }, { text: 5 }]);
    expect(h.split("\n")).toHaveLength(11);
    expect(h).toContain("[details withheld for security]");
    expect(h).not.toContain("AB1234567");
    expect(simHistory("nonsense")).toBe("");
  });
  it("drops unexpected facts", () => expect(simKnown({ travelers: 2, budgetGbp: -1, travelDates: "June", evil: "x" })).toEqual({ travelers: 2, travelDates: "June" }));
  it("offers questions from the agency's own content, and sums up the hand-off rules", () => {
    expect(testQuestions({ trips: [{ ...emptyTrip(), name: "Bali Escape", seasons: [{ name: "Low", dates: "1 Jun – 30 Jun", adult: 900, child: null, single: null }] }], packages: ["Ski for 6"], faqs: ["How do I book?"], currency: "GBP" })).toEqual(["Any Bali deals in June for 2?", "What is included in Ski for 6?", "How do I book?"]);
    expect(testQuestions({ trips: [], packages: [], faqs: [], currency: "GBP" })).toEqual([]);
    expect(handoffSummary(DEFAULT_RULES, "GBP")).toBe("Asked, or trip > £5,000, or group 8+, or nearly full");
    expect(handoffSummary({ tripValue: { on: false, over: 1 }, groupSize: { on: false, min: 8 }, fewSeats: { on: false } }, "GBP")).toBe("Asked");
  });
});

describe("analytics", () => {
  const now = new Date("2027-03-31T12:00:00Z");
  const at = (daysAgo: number, hour = 12) => { const d = new Date(now.getTime() - daysAgo * 86_400_000); d.setUTCHours(hour, 0, 0, 0); return d; };
  const lead = (id: string, conversationId: string, stage: ARow["leads"][number]["stage"], events: ARow["leads"][number]["events"] = [], over: Partial<ARow["leads"][number]> = {}): ARow["leads"][number] => ({ id, conversationId, stage, value: 1000, ownerId: "u1", tripType: "Beach", quoteSentAt: null, events, ...over });
  const rows: ARow = {
    conversations: [{ id: "a", createdAt: at(2, 22) }, { id: "b", createdAt: at(3, 10) }, { id: "c", createdAt: at(4, 10) }, { id: "silent", createdAt: at(1) }, { id: "old", createdAt: at(40) }],
    messages: [
      { conversationId: "a", sender: "CUSTOMER", createdAt: at(2, 22) },
      { conversationId: "a", sender: "AI", createdAt: new Date(at(2, 22).getTime() + 4000) },
      { conversationId: "a", sender: "HUMAN", createdAt: new Date(at(2, 22).getTime() + 10 * 60_000) },
      { conversationId: "b", sender: "CUSTOMER", createdAt: at(3, 10) },
      { conversationId: "c", sender: "CUSTOMER", createdAt: at(4, 10) },
      { conversationId: "old", sender: "CUSTOMER", createdAt: at(40) },
    ],
    leads: [
      lead("1", "a", "BOOKED", [{ type: "quote_sent", detail: "1000", createdAt: at(2) }, { type: "stage_changed", detail: "BOOKED", createdAt: at(1) }], { value: 2000 }),
      lead("2", "b", "LOST", [{ type: "stage_changed", detail: "QUOTE_SENT", createdAt: at(3) }, { type: "stage_changed", detail: "LOST", createdAt: at(2) }], { tripType: null }),
      lead("3", "c", "NEW"),
    ],
    handoffs: [{ conversationId: "a", startedAt: new Date(at(2, 22).getTime() + 4000), manual: false }],
    assignees: { a: "u1" },
  };
  const r = computeAnalytics(rows, { range: 30, now, timeZone: "UTC", outsideHours: (d) => d.getUTCHours() >= 18 });

  it("counts enquiries (people who wrote) and compares with the period before", () => {
    expect(r.kpis.enquiries.value).toBe(3);
    expect(r.kpis.enquiries.change).toEqual({ up: true, percent: 200 });
    expect(r.kpis.bookings.change).toBeNull();
  });
  it("keeps each funnel step no bigger than the one before, and remembers how far a lost lead got", () => {
    expect(r.funnel).toEqual([3, 2, 2, 1, 1]);
    expect(furthestStage(rows.leads[1]!)).toBe(2);
    expect(r.kpis.conversion.value).toBeCloseTo(33.33, 1);
    expect([r.kpis.quotes.value, r.kpis.bookings.value, r.kpis.bookedValue]).toEqual([2, 1, 2000]);
  });
  it("measures the out-of-hours reply and the team's reply after a handoff", () => {
    expect(r.away).toEqual({ share: 33, total: 1, answered: 1, medianSeconds: 4 });
    expect(r.team("u1")).toEqual({ booked: 1, value: 2000, replyMinutes: (10 * 60 - 4) / 60 });
    expect(r.team("nobody")).toEqual({ booked: 0, value: 0, replyMinutes: null });
    expect(r.hourly[22]).toBe(1);
  });
  it("shares add up to 100 and unknown types come last", () => {
    const s = typeShares(["Beach", "Beach", "Ski", null, "City", "A", "B", "C", "D"]);
    expect(s.reduce((a, x) => a + x.percent, 0)).toBe(100);
    expect(s.at(-1)!.name).toBe("Other");
    expect(typeShares([])).toEqual([]);
  });
  it("small helpers", () => {
    expect([asRange("7"), asRange("12"), asRange(undefined)]).toEqual([7, 30, 30]);
    expect([median([]), median([3, 1, 2]), median([4, 2])]).toEqual([null, 2, 3]);
    expect(change(50, 100)).toEqual({ up: false, percent: 50 });
  });
});
