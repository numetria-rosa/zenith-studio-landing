import { describe, expect, it } from "vitest";
import { cleanTrip, type TripFields } from "./kb/trip";
import { budgetIn, matchPrompt, matchTrips, occasionIn, wantsMatches } from "./trip-match";

const TODAY = new Date("2027-01-10T00:00:00Z");
const trip = (name: string, f: Partial<TripFields>) => ({ id: name, fields: { ...cleanTrip({}), name, destination: `${name} land`, ...f } as TripFields });
const season = (name: string, dates: string, adult: number) => ({ name, dates, adult, child: null, single: null });
const dep = (date: string, seats: number | null) => ({ date, from: "London Heathrow", seats });
const RAMADAN = { name: "Ramadan 2027", startDate: new Date("2027-02-08T00:00:00Z"), endDate: new Date("2027-03-09T00:00:00Z") };

const trips = [
  trip("Cheap", { seasons: [season("All year", "1 Jan – 31 Dec", 600)], departureMode: "any" }),
  trip("Mid", { seasons: [season("Low", "1 Jan – 30 Jun", 900), season("High", "1 Jul – 31 Dec", 1500)], departureMode: "any" }),
  trip("Dear", { seasons: [season("All year", "1 Jan – 31 Dec", 3000)], departureMode: "any" }),
  trip("Sold", { seasons: [season("All year", "1 Jan – 31 Dec", 500)], departureMode: "fixed", departures: [dep("20 Feb 2027", 0)] }),
  trip("Few", { seasons: [season("All year", "1 Jan – 31 Dec", 800)], departureMode: "fixed", departures: [dep("20 Feb 2027", 2), dep("20 Jun 2027", 10)] }),
];
const base = { adults: 2, mixedParty: false, occasions: [RAMADAN], today: TODAY };

describe("reading the budget", () => {
  it("finds an amount after a budget word", () => {
    expect(budgetIn("anything under £2,000?")).toBe(2000);
    expect(budgetIn("my budget is 1500")).toBe(1500);
    expect(budgetIn("up to 3k please")).toBe(3000);
    expect(budgetIn("we are 2 adults")).toBeNull();
  });
  it("runs only with a budget, or a request for options when one is known", () => {
    expect(wantsMatches("under £900", undefined)).toBe(true);
    expect(wantsMatches("what do you recommend?", 1000)).toBe(true);
    expect(wantsMatches("what do you recommend?", undefined)).toBe(false);
  });
  it("spots an occasion by its name without the year", () => {
    expect(occasionIn("trips for ramadan", [RAMADAN])?.name).toBe("Ramadan 2027");
    expect(occasionIn("trips for summer", [RAMADAN])).toBeNull();
  });
});

describe("matching trips", () => {
  it("keeps only trips inside a group budget, cheapest first, and drops sold out ones", () => {
    const o = matchTrips(trips, { ...base, message: "2 of us, under £2000", budget: 2000 });
    expect(o.basis).toBe("group");
    expect(o.matches.map((m) => m.name)).toEqual(["Cheap", "Few", "Mid"]);
    expect(o.matches.find((m) => m.name === "Cheap")?.total).toBe(1200);
  });
  it("treats the budget as per person when it says so", () => {
    const o = matchTrips(trips, { ...base, message: "under £700 per person", budget: 700 });
    expect(o.matches.map((m) => m.name)).toEqual(["Cheap"]);
  });
  it("flags few seats and uses the departure inside the occasion", () => {
    const o = matchTrips(trips, { ...base, message: "ramadan under £2000", budget: 2000 });
    expect(o.occasion?.name).toBe("Ramadan 2027");
    const few = o.matches.find((m) => m.name === "Few");
    expect(few?.fewLeft).toEqual({ seats: 2, date: "20 Feb 2027" });
    expect(o.matches[0]!.name).toBe("Few"); // the one that departs in the window comes first
  });
  it("drops a fixed-departure trip with nothing in the asked month", () => {
    const o = matchTrips(trips, { ...base, message: "in april under £3000", budget: 3000 });
    expect(o.matches.map((m) => m.name)).not.toContain("Few");
  });
  it("picks the season price for the asked month", () => {
    const o = matchTrips(trips, { ...base, message: "august, under £4000", budget: 4000 });
    expect(o.matches.find((m) => m.name === "Mid")?.perPerson).toBe(1500);
  });
  it("never lists more than five", () => {
    const many = Array.from({ length: 9 }, (_, i) => trip(`T${i}`, { seasons: [season("All", "1 Jan – 31 Dec", 100 + i)], departureMode: "any" }));
    expect(matchTrips(many, { ...base, message: "under 5000", budget: 5000 }).matches).toHaveLength(5);
  });
  it("names the cheapest open trip when nothing fits", () => {
    const o = matchTrips(trips, { ...base, message: "under £100 per person", budget: 100 });
    expect(o.matches).toEqual([]);
    expect(o.cheapest?.name).toBe("Cheap");
    expect(matchPrompt(o, "GBP")).toContain("nothing fits");
  });
});

describe("the prompt block", () => {
  it("lists the trips with exact prices and the few-left alert", () => {
    const text = matchPrompt(matchTrips(trips, { ...base, message: "ramadan under £2000", budget: 2000 }), "GBP");
    expect(text).toContain("Suggest ONLY trips from this list");
    expect(text).toContain("£800 per person");
    expect(text).toContain("only 2 seats left on 20 Feb 2027");
    expect(text).toContain("departs around Ramadan 2027");
  });
  it("is empty with no trips", () => {
    expect(matchPrompt(matchTrips([], { ...base, message: "under 500", budget: 500 }), "GBP")).toBe("");
  });
});
