import { describe, expect, it, vi } from "vitest";

const store = vi.hoisted(() => ({ upserts: [] as { where: unknown; create: { question: string; key: string } }[], faqs: [] as { title: string; fields: object }[] }));
vi.mock("@/lib/db", () => ({ db: { waUnansweredQuestion: { upsert: async (a: never) => void store.upserts.push(a) }, waKbDocument: { findMany: async () => store.faqs } } }));

import { DEFAULT_RULES, cleanRules, groupFrom, groupPackageLine, isKnowledgeGap, packagesFor, questionKey, ruleHit, tripValue, withNamedPackages, withoutEmojis } from "./agent-rules";
import { recordUnanswered, teamReasonFor, type TravelContext } from "./agent-travel";

const PACKAGES = [
  { name: "Bali Honeymoon for Two", adults: 2, children: 0, infants: 0, total: 2780 },
  { name: "Orlando Family Fun", adults: 2, children: 2, infants: 0, total: 4380 },
  { name: "Company Retreat", adults: 12, children: 0, infants: 0, total: 21600 },
  { name: "No price yet", adults: 2, children: 0, infants: 0, total: null },
];

describe("hand-off rules", () => {
  it("start from the defaults and refuse nonsense", () => {
    expect(cleanRules(null)).toEqual(DEFAULT_RULES);
    expect(["SEK", "AED", "EUR"].map((c) => cleanRules(null, c as "SEK").tripValue.over)).toEqual([70000, 25000, 5000]);
    expect(cleanRules({ tripValue: { on: true, over: 40000 } }, "SEK").tripValue.over).toBe(40000);
    expect(cleanRules({ tripValue: { on: false, over: -5 }, groupSize: { on: "yes", min: 1 } })).toEqual({ tripValue: { on: false, over: 5000 }, groupSize: { on: true, min: 8 }, fewSeats: { on: true } });
    expect(cleanRules({ tripValue: { on: true, over: "7,500" }, groupSize: { on: true, min: 12 } }).groupSize.min).toBe(12);
  });
  it("send big groups and big trips to the team, and respect a switched-off rule", () => {
    expect(ruleHit(DEFAULT_RULES, { travellers: 8, value: null }, "GBP")).toMatch(/group of 8/);
    expect(ruleHit(DEFAULT_RULES, { travellers: 2, value: 5001 }, "GBP")).toMatch(/over £5,000/);
    expect(ruleHit(DEFAULT_RULES, { travellers: 2, value: 5000 }, "GBP")).toBeNull();
    expect(ruleHit({ tripValue: { on: false, over: 5000 }, groupSize: { on: false, min: 8 }, fewSeats: { on: false } }, { travellers: 40, value: 90000, fewLeft: { name: "Bali", seats: 2, date: "12 Jul 2027" } }, "GBP")).toBeNull();
  });
  it("tell the team about a nearly full trip, unless that rule is off", () => {
    const few = { name: "Bali Escape", seats: 2, date: "12 Jul 2027" };
    expect(ruleHit(DEFAULT_RULES, { travellers: 2, value: 900, fewLeft: few }, "GBP")).toBe("Bali Escape has only 2 seats left on 12 Jul 2027 (your rule: tell the team about nearly full departures)");
    expect(ruleHit(DEFAULT_RULES, { travellers: 2, value: 900, fewLeft: { ...few, seats: 1 } }, "GBP")).toMatch(/only 1 seat left/);
    expect(ruleHit({ ...DEFAULT_RULES, fewSeats: { on: false } }, { travellers: 2, value: 900, fewLeft: few }, "GBP")).toBeNull();
    expect(cleanRules({}).fewSeats.on).toBe(true);
  });
  it("only values a trip from something solid", () => {
    expect(tripValue({ budget: 7000, travellers: 2, reply: "Lovely.", matches: [] })).toBe(7000);
    expect(tripValue({ travellers: 6, reply: "It is *£1,190 per person*.", matches: [] })).toBe(7140);
    expect(tripValue({ travellers: 6, reply: "Bali £1,190 per person, Dubai £849 per person.", matches: [] })).toBeNull();
    expect(tripValue({ travellers: 12, reply: "Our Company Retreat is £21,600.", matches: [PACKAGES[2]!] })).toBe(21600);
    expect(tripValue({ travellers: null, reply: "The deposit is £200.", matches: [] })).toBeNull();
  });
});

describe("group packages", () => {
  it("match the exact group only", () => {
    expect(packagesFor(groupFrom("Bali for 2 in June?"), PACKAGES).map((p) => p.name)).toEqual(["Bali Honeymoon for Two"]);
    expect(packagesFor(groupFrom("Orlando for 2 adults and 2 children"), PACKAGES).map((p) => p.name)).toEqual(["Orlando Family Fun"]);
    expect(packagesFor(groupFrom("And the deposit?", 2), PACKAGES)).toHaveLength(1);
    expect(packagesFor(groupFrom("Anything in June?"), PACKAGES)).toEqual([]);
  });
  it("are given to the agent with the whole-group price", () => {
    expect(groupPackageLine([PACKAGES[0]!], "GBP")).toContain("Bali Honeymoon for Two: £2,780 in total for 2 adults");
    expect(groupPackageLine([], "GBP")).toBe("");
  });
});

describe("a quoted package", () => {
  const matches = [{ ...PACKAGES[1]!, id: "p1" }];
  it("is listed as a source once, only when the reply names it", () => {
    expect(withNamedPackages([], "Our Orlando Family Fun package is £4,380.", matches)).toEqual([{ id: "p1", kind: "GROUP_PACKAGE", title: "Orlando Family Fun" }]);
    expect(withNamedPackages([{ id: "p1", kind: "GROUP_PACKAGE", title: "Orlando Family Fun" }], "Orlando Family Fun", matches)).toHaveLength(1);
    expect(withNamedPackages([], "Which airport?", matches)).toEqual([]);
  });
});

describe("questions Zeen could not answer", () => {
  const gap = { intent: "other" as const, kbIdsUsed: [], guards: ["hedge"] };
  it("are told apart from hand-offs that need a person", () => {
    expect(isKnowledgeGap(gap)).toBe(true);
    expect(isKnowledgeGap({ ...gap, intent: "pricing" })).toBe(true);
    expect(isKnowledgeGap({ ...gap, intent: "visa_question" })).toBe(true);
    for (const intent of ["complaint", "person_request", "payment_dispute", "emergency", "booking_interest"] as const) expect(isKnowledgeGap({ ...gap, intent })).toBe(false);
    expect(isKnowledgeGap({ ...gap, intent: null })).toBe(false);
    expect(isKnowledgeGap({ ...gap, kbIdsUsed: ["c1"] })).toBe(false);
    expect(isKnowledgeGap({ ...gap, guards: ["language_disabled"] })).toBe(false);
  });
  it("are counted together whatever the punctuation, in any alphabet", () => {
    expect(questionKey("Do you include  travel insurance?")).toBe(questionKey("do you include travel insurance"));
    expect(questionKey("هل التأمين مشمول؟")).toBe("هل التأمين مشمول");
  });
  it("never store a passport number", async () => {
    store.upserts.length = 0;
    expect(await recordUnanswered("a1", "my passport is AB1234567", "Sam")).toBe(false);
    expect(await recordUnanswered("a1", "??", null)).toBe(false);
    expect(await recordUnanswered("a1", "Kids club in Orlando?", "Sam")).toBe(true);
    expect(store.upserts).toHaveLength(1);
    expect(store.upserts[0]!.where).toEqual({ agencyId_key: { agencyId: "a1", key: "kids club in orlando" } });
  });
});

describe("why a reply brings the team in", () => {
  const context: TravelContext = { rules: DEFAULT_RULES, currency: "GBP", group: null, matches: [], fewLeft: [{ name: "Bali Escape", seats: 2, date: "12 Jul 2027" }], promptLine: "", matchLine: "", trips: [], packages: [], custom: null };
  it("an answer marked 'then hand over'", async () => {
    store.faqs = [{ title: "Refunds", fields: { question: "Refunds", answer: "See our policy", handoffAfter: true } }];
    expect(await teamReasonFor("a1", context, "See our policy", null, [{ id: "f1", kind: "FAQ", title: "Refunds" }])).toMatch(/Refunds/);
  });
  it("otherwise the owner's rules, and nothing for an ordinary reply", async () => {
    store.faqs = [];
    expect(await teamReasonFor("a1", context, "Yes, we go to Bali.", { travelers: 9 }, [])).toMatch(/group of 9/);
    expect(await teamReasonFor("a1", context, "Yes, we go to Bali.", { travelers: 2 }, [])).toBeNull();
  });
  it("a promise to check, so the customer is not left waiting", async () => {
    store.faqs = [];
    expect(await teamReasonFor("a1", context, "Lunch: I’ll check with the team and get back to you.", null, [])).toMatch(/will check/);
    expect(await teamReasonFor("a1", context, "We’ll check your arrival and get back to you.", null, [])).toMatch(/will check/);
    expect(await teamReasonFor("a1", context, "Our team will confirm the final amount.", null, [])).toBeNull();
  });
  it("a nearly full trip the reply offers, but not one it does not mention", async () => {
    store.faqs = [];
    expect(await teamReasonFor("a1", context, "I'd suggest the Bali Escape, from £899 per person.", { travelers: 2 }, [])).toMatch(/Bali Escape has only 2 seats left/);
    expect(await teamReasonFor("a1", context, "I'd suggest Dubai Break, from £799 per person.", { travelers: 2 }, [])).toBeNull();
  });
});

describe("withoutEmojis", () => {
  it("takes emojis out and leaves prices, lists and trade marks alone", () => {
    expect(withoutEmojis("- Return flights ✈️\n- Yoga \u{1F9D8}‍♂️\nTotal £2,750 \u{1F60A}.")).toBe("- Return flights\n- Yoga\nTotal £2,750.");
    expect(withoutEmojis("Zeen™ quotes £899")).toBe("Zeen™ quotes £899");
  });
});
