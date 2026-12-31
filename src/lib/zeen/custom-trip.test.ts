import { describe, expect, it } from "vitest";
import { LANGUAGES } from "@/lib/whatsapp-umrah/agent/types";
import { basicLines, budgetTotal, cleanBrief, cleanWish, emptyBrief, customPrompt, customTurn, briefLines, guidePrice, samePlace, statementsOnly, type TripBrief } from "./custom-trip";
import { CUSTOM_WORDS } from "./custom-trip-words";
import { cleanCustomTrips, customTripsProblem } from "./kb/custom";

const settings = cleanCustomTrips({ on: true, places: ["Italy", "Greece"], notPlaces: ["Cuba"], minNights: 5, maxGroup: 10, fee: { amount: 150, per: "trip" }, priceMode: "guide", childPercent: 50,
  rows: [{ place: "Italy", level: "comfort", low: 250, high: 350 }, { place: "Italy", level: "luxury", low: 600, high: 900 }, { place: "Greece", level: "comfort", dates: "1 Jun – 31 Aug", low: 300, high: 400 }, { place: "Greece", level: "comfort", low: 200, high: 280 }], own: ["Do you have mobility needs?"] });
const wish = (w: object) => cleanWish(w);
const turn = (saved: TripBrief | null, read: object, more: object = {}) => customTurn({ settings, currency: "USD", saved, read, said: "Lovely.", message: "hi", language: "en", ...more });

describe("the guide price", () => {
  it("is the agency's own nightly range times nights and people", () => {
    expect(guidePrice(settings, wish({ destinations: ["Tuscany, Italy"], nights: 10, adults: 2, style: "comfort" }))).toEqual({ low: 5000, high: 7000 });
    expect(guidePrice(settings, wish({ destinations: ["Italy"], nights: 10, adults: 2 }))).toEqual({ low: 5000, high: 18000 }); // style unknown: the whole range
    expect(guidePrice(settings, wish({ destinations: ["Italy"], nights: 10, adults: 2, childAges: [4, 8], style: "comfort" }))).toEqual({ low: 7500, high: 10500 });
  });
  it("uses the season's own line, and the whole year's outside it", () => {
    expect(guidePrice(settings, wish({ destinations: ["Greece"], nights: 10, adults: 1, dates: "14 July" }))).toEqual({ low: 3000, high: 4000 });
    expect(guidePrice(settings, wish({ destinations: ["Greece"], nights: 10, adults: 1, dates: "October" }))).toEqual({ low: 2000, high: 2800 });
    expect(guidePrice(settings, wish({ destinations: ["Greece"], nights: 10, adults: 1 }))).toEqual({ low: 2000, high: 4000 });
    // A stay date no line covers is not priced at all.
    expect(guidePrice({ ...settings, rows: [settings.rows[2]!] }, wish({ destinations: ["Greece"], nights: 10, adults: 1, dates: "October" }))).toBeNull();
  });
  it("is never given with a place, a head count or a child price missing", () => {
    expect(guidePrice(settings, wish({ destinations: ["Italy", "Japan"], nights: 10, adults: 2 }))).toBeNull();
    expect(guidePrice(settings, wish({ destinations: ["Italy"], nights: 10 }))).toBeNull();
    expect(guidePrice({ ...settings, childPercent: null }, wish({ destinations: ["Italy"], nights: 10, adults: 2, childAges: [4] }))).toBeNull();
    expect(guidePrice({ ...settings, priceMode: "pass" }, wish({ destinations: ["Italy"], nights: 10, adults: 2 }))).toBeNull();
  });
});

describe("a custom trip chat", () => {
  it("asks two things at a time, skips what is known, then hands over with the price and the fee", () => {
    const a = turn(null, { destinations: ["Italy"], adults: 2 })!;
    expect(a.text).toContain(CUSTOM_WORDS.en.ask.dates);
    expect(a.text).toContain(CUSTOM_WORDS.en.ask.nights);
    expect(a.text).not.toContain(CUSTOM_WORDS.en.ask.people);
    expect(a.team).toBeNull();
    const b = turn(a.brief, { dates: "June", nights: 10 })!;
    expect(b.text).toContain(CUSTOM_WORDS.en.ask.budget);
    const c = turn(b.brief, { budget: 4000, budgetPer: "total", flights: false, style: "comfort" })!;
    expect(c.text).toContain("mobility needs");
    const d = turn(c.brief, { mustSee: ["Rome"], notes: ["one knee is bad"] })!;
    const e = turn(d.brief, { pace: "relaxed" })!;
    expect(e.brief.done).toBe(true);
    expect(e.text).toContain("between *$5,000* and *$7,000*");
    expect(e.text).toContain(CUSTOM_WORDS.en.overBudget);
    expect(e.text).toContain("$150");
    expect(e.text).toContain("within one working day");
    expect(e.team).toContain("Italy, 10 nights, June, 2 adults");
    expect(briefLines(e.brief, settings, "USD").map(([l]) => l)).toEqual(expect.arrayContaining(["Place", "Guide price given", "Check"]));
  });
  it("never asks one thing more than twice, so a silent client is still handed over", () => {
    let b: TripBrief | null = null;
    let turns = 0;
    for (; turns < 20; turns++) { const t: NonNullable<ReturnType<typeof turn>> = turn(b, {})!; b = t.brief; if (t.team) break; }
    expect(b!.done).toBe(true);
    expect(turns).toBeLessThan(10);
    expect(Math.max(...Object.values(b!.asked))).toBeLessThanOrEqual(2);
    expect(briefLines(b!, settings, "USD").find(([l]) => l === "Still to ask")![1]).toContain("Budget");
  });
  it("accepts 'I don't know' and 'that is all'", () => {
    const asked = turn(null, { destinations: ["Italy"] })!;
    expect(asked.text).toContain(CUSTOM_WORDS.en.ask.dates);
    expect(turn(asked.brief, { unsure: ["dates"] })!.text).not.toContain(CUSTOM_WORDS.en.ask.dates);
    expect(turn(emptyBrief(), { destinations: ["Italy"], finished: true })!.team).toContain("Italy");
  });
  it("keeps a question the model could not answer safely for the advisor", () => {
    const t = turn(null, { destinations: ["Italy"] }, { said: null, message: "Is the ferry $40?" })!;
    expect(t.text).toContain(CUSTOM_WORDS.en.noted);
    expect(t.brief.openQuestions).toEqual(["Is the ferry $40?"]);
  });
  it("tells the advisor about a change after the hand over, and stays out of the way otherwise", () => {
    const done = turn(emptyBrief(), { destinations: ["Italy"], nights: 10, adults: 2, finished: true })!.brief;
    expect(turn(done, { destinations: ["Italy"], nights: 10 })).toBeNull();
    const changed = turn(done, { nights: 7 })!;
    expect(changed.brief.nights).toBe(7);
    expect(changed.team).toContain("changed");
  });
  it("flags what is outside the agency's limits", () => {
    const b = turn(emptyBrief(), { destinations: ["Japan"], nights: 3, adults: 12, finished: true })!.brief;
    const check = briefLines(b, settings, "USD").find(([l]) => l === "Check")![1];
    expect(check).toContain("Japan is not on your list");
    expect(check).toContain("minimum of 5 nights");
    expect(check).toContain("maximum group of 10");
  });
  it("speaks all ten languages, and never leaves a placeholder", () => {
    for (const language of LANGUAGES) {
      const q = turn(null, { destinations: ["Italy"] }, { language })!;
      expect(q.text).toContain(CUSTOM_WORDS[language].ask.dates);
      const end = turn(emptyBrief(), { destinations: ["Italy"], nights: 10, adults: 2, budget: 100, finished: true, style: "comfort" }, { language })!;
      expect(end.text).toContain("$5,000");
      expect(end.text).not.toMatch(/[{}]|undefined|[–—]/);
    }
  });
  it("drops the model's own questions", () => {
    expect(statementsOnly("Italy is a great choice. When would you like to go?")).toBe("Italy is a great choice.");
    expect(statementsOnly("¡Qué bien! ¿Cuándo quiere ir?")).toBe("¡Qué bien!");
    expect(statementsOnly("Which dates?")).toBe("");
  });
});

it("keeps a budget in the client's own currency, and never compares or converts it", () => {
  const b = turn(emptyBrief(), { destinations: ["Italy"], nights: 10, adults: 2, budget: 3000, budgetPer: "total", budgetCurrency: "eur", finished: true, style: "comfort" })!;
  expect(b.text).toContain("EUR 3,000");
  expect(b.text).not.toContain(CUSTOM_WORDS.en.overBudget);
  const lines = Object.fromEntries(briefLines(b.brief, settings, "USD"));
  expect(lines["Budget"]).toBe("EUR 3,000 in total");
  expect(lines["Check"]).toContain("budget is in EUR, not your currency");
  expect(budgetTotal(b.brief, "USD")).toBeNull();
  expect(budgetTotal(b.brief, "EUR")).toBe(3000);
});

it("only takes a question as declined once it was asked", () => {
  const read = { destinations: ["Italy"], dates: "May", nights: 7, adults: 2, unsure: ["budget"] };
  const first = turn(null, read)!;
  expect(first.text).toContain(CUSTOM_WORDS.en.ask.budget);
  expect(turn(first.brief, read)!.text).not.toContain(CUSTOM_WORDS.en.ask.budget);
});

it("still asks when the model calls a first message finished", () => {
  const first = turn(null, { destinations: ["Italy"], dates: "septembre", nights: 7, adults: 2, childrenWithoutAge: 1, finished: true })!;
  expect(first.brief.done).toBe(false);
  expect(first.brief.dates).toMatch(/^sep/i);
  expect(first.text).toContain(CUSTOM_WORDS.en.ask.childAges);
});

it("reads one note written as a text, and cuts a trip down to its basic lines", () => {
  expect(cleanWish({ notes: "honeymoon" }).notes).toEqual(["honeymoon"]);
  expect(basicLines("Trip: Greek Islands Cruise\nHotel: Aegean Star\nDay 1: Athens\nFrom price: £1,820 per person")).toBe("Trip: Greek Islands Cruise\nFrom price: £1,820 per person");
});

it("reads places as whole words", () => {
  expect(samePlace("Rome, Italy", "Italy")).toBe(true);
  expect(samePlace("Niger", "Nigeria")).toBe(false);
});

it("never shows the guide prices to the model, and survives nonsense from a browser", () => {
  expect(customPrompt(settings, null, "USD")).not.toMatch(/250|350|600|900/);
  expect(cleanBrief("x")).toBeNull();
  expect(cleanBrief({ nights: "ten", asked: { place: -1 }, childAges: [4, "a", 99] })).toMatchObject({ nights: null, asked: {}, childAges: [4] });
  expect(customTripsProblem(cleanCustomTrips({}))).toContain("at least one place");
  expect(customTripsProblem(cleanCustomTrips({ places: ["Italy"], priceMode: "guide", rows: [{ place: "Italy", low: 300, high: 200 }] }))).toContain("above");
  expect(customTripsProblem(settings)).toBeNull();
});
