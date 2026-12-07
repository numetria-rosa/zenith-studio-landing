import { describe, expect, it } from "vitest";
import { formatMoney, parseCount, parseMoney } from "./money";
import { cleanTrip, durationLabel, emptyTrip, fromPrice, nextDeparture, parseDay, seatStatus, shortDay, tripAvailability, tripCoverage, tripPreview, tripStepsComplete, tripSummaryLine, tripToText, type TripFields } from "./trip";

const bali = (): TripFields => ({
  ...emptyTrip(),
  name: "Bali Escape",
  destination: "Seminyak, Bali, Indonesia",
  types: ["Beach", "Honeymoon"],
  nights: 7,
  hotels: [{ name: "The Seminyak Beach Resort", stars: 4, board: "Breakfast", nights: 7 }],
  rooms: [{ name: "Deluxe double", supplement: 0, sleeps: 2 }, { name: "Pool villa", supplement: 320, sleeps: 2 }],
  seasons: [
    { name: "Low", dates: "1 Jan – 31 Mar", adult: 1090, child: 760, single: 290 },
    { name: "Shoulder", dates: "1 Apr – 30 Jun", adult: 1190, child: 830, single: 320 },
    { name: "Peak", dates: "1 Jul – 31 Aug", adult: 1490, child: 1040, single: 380 },
  ],
  deposit: 200,
  includesFlights: true,
  airports: ["London Heathrow", "Manchester"],
  departures: [{ date: "14 Jun 2027", from: "Heathrow", seats: 12 }, { date: "21 Jun 2027", from: "Manchester", seats: 3 }, { date: "28 Jun 2027", from: "Heathrow", seats: 0 }],
  included: [{ label: "Return flights", state: "included" }, { label: "Visa", state: "excluded" }, { label: "Tourist tax", state: "unset" }],
  extras: [{ name: "Ubud temple day tour", price: 65, per: "Person" }],
  itinerary: [{ days: "1", text: "Fly London to Denpasar" }],
});

describe("money", () => {
  it("formats and parses", () => {
    expect(formatMoney(1190)).toBe("£1,190");
    expect(formatMoney(1190.5, "USD")).toBe("$1,190.50");
    expect(parseMoney("£1,090")).toBe(1090);
    expect(parseMoney("")).toBeNull();
    expect(parseMoney("abc")).toBeNull();
    expect(parseMoney(-5)).toBeNull();
    expect(parseCount(" 12 ")).toBe(12);
    expect(parseCount("1.5")).toBeNull();
  });
});

describe("dates", () => {
  it("reads the usual ways of writing a day", () => {
    expect(parseDay("14 Jun 2027")?.toISOString().slice(0, 10)).toBe("2027-06-14");
    expect(parseDay("14 June 2027")?.toISOString().slice(0, 10)).toBe("2027-06-14");
    expect(parseDay("2027-06-14")?.toISOString().slice(0, 10)).toBe("2027-06-14");
    expect(parseDay("14/06/2027")?.toISOString().slice(0, 10)).toBe("2027-06-14");
    expect(parseDay("31 Feb 2027")).toBeNull();
    expect(parseDay("soon")).toBeNull();
  });
  it("picks the next departure that still has seats", () => {
    const t = bali();
    const next = nextDeparture(t, new Date(Date.UTC(2027, 5, 15)));
    expect(next && shortDay(next.date)).toBe("21 Jun");
    expect(nextDeparture(t, new Date(Date.UTC(2027, 5, 29)))).toBeNull();
  });
});

describe("availability and price", () => {
  it("derives the status from seats", () => {
    expect(seatStatus(12)).toBe("available");
    expect(seatStatus(3)).toBe("few");
    expect(seatStatus(0)).toBe("sold_out");
  });
  it("is available while any departure has room, sold out only when all are gone", () => {
    const t = bali();
    expect(tripAvailability(t)).toBe("available");
    expect(tripAvailability({ ...t, departures: [{ date: "1 Jan 2027", from: "", seats: 0 }] })).toBe("sold_out");
    expect(tripAvailability({ ...t, departures: [{ date: "1 Jan 2027", from: "", seats: 2 }] })).toBe("few");
    expect(tripAvailability({ ...t, departureMode: "request" })).toBe("request");
  });
  it("follows the 'from' rule", () => {
    const t = bali();
    expect(fromPrice(t)).toBe(1090);
    expect(fromPrice({ ...t, fromPriceAs: "Highest season" })).toBe(1490);
    expect(fromPrice(emptyTrip())).toBeNull();
  });
  it("words the duration", () => {
    expect(durationLabel(7, "nights_days")).toBe("7 nights / 8 days");
    expect(durationLabel(1, "nights")).toBe("1 night");
    expect(durationLabel(7, "days")).toBe("8 days");
    expect(durationLabel(null, "nights")).toBe("");
  });
  it("summarises for the card", () => expect(tripSummaryLine(bali())).toBe("3 seasons · 2 room types"));
});

describe("coverage", () => {
  it("counts what Zeen can answer", () => {
    const done = tripCoverage(bali()).filter((x) => x.done).length;
    expect(done).toBe(12);
    expect(tripCoverage(emptyTrip()).filter((x) => x.done).length).toBe(0);
  });
  it("ticks steps", () => expect(tripStepsComplete(bali())).toEqual([true, true, true, true, true, false]));
});

describe("tripToText", () => {
  const text = tripToText(bali(), "GBP", { cancellation: "Free cancellation up to 8 weeks before", visa: "Indonesia visa on arrival" });
  it("spells out every price, date and seat count a reply may quote", () => {
    for (const s of ["£1,090 per person", "£1,190 per person", "£1,490 per person", "From price: £1,090", "Deposit: £200", "14 Jun 2027 from Heathrow, 12 seats left", "21 Jun 2027 from Manchester, 3 seats left", "28 Jun 2027 from Heathrow, sold out", "supplement £320 per person", "included in the price", "Optional extra: Ubud temple day tour, £65 per person"]) expect(text).toContain(s);
  });
  it("separates included from not included", () => {
    expect(text).toContain("Included: Return flights");
    expect(text).toContain("Not included: Visa");
    expect(text).not.toContain("Tourist tax");
  });
  it("carries the agency's cancellation and visa wording", () => {
    expect(text).toContain("Cancellation: Free cancellation up to 8 weeks before");
    expect(text).toContain("Passport and visa: Indonesia visa on arrival");
  });
  it("says nothing about what is blank", () => expect(tripToText(emptyTrip())).not.toMatch(/Deposit|Departure airports|Optional extra/));
});

describe("cleanTrip", () => {
  it("throws away unknown keys and fixes types", () => {
    const t = cleanTrip({ name: "  Bali   Escape ", nights: "7", seasons: [{ name: "Low", adult: "£1,090", child: "x" }], evil: "<script>", types: ["Beach", "Beach", ""], departureMode: "nope", cover: "http://x" });
    expect(t.name).toBe("Bali Escape");
    expect(t.nights).toBe(7);
    expect(t.seasons[0]).toMatchObject({ adult: 1090, child: null });
    expect(t.types).toEqual(["Beach"]);
    expect(t.departureMode).toBe("fixed");
    expect(t.cover).toBeNull();
    expect("evil" in t).toBe(false);
  });
  it("copes with rubbish", () => {
    expect(cleanTrip(null).name).toBe("");
    expect(cleanTrip("x").hotels).toEqual([]);
  });
  it("keeps a small image and drops a big one", () => {
    expect(cleanTrip({ cover: "data:image/jpeg;base64,AAAA" }).cover).toBe("data:image/jpeg;base64,AAAA");
    expect(cleanTrip({ cover: "data:image/jpeg;base64," + "A".repeat(100_000) }).cover).toBeNull();
  });
});

describe("tripPreview", () => {
  const today = new Date(Date.UTC(2027, 0, 1));
  it("builds the example from the entered prices, flights and next departure", () => {
    const p = tripPreview({ ...bali(), included: [{ label: "Return flights", state: "included" }, { label: "Airport transfers", state: "included" }, { label: "Breakfast", state: "included" }] }, "GBP", today);
    expect(p.question).toBe("Any Bali deals in January for 2?");
    expect(p.bold).toBe("£1,090 per person");
    expect(p.answer).toBe("Our Bali Escape is £1,090 per person in January for 7 nights, with flights from Heathrow or Manchester, airport transfers and breakfast. Next departure is 14 June. Would you like to book it?");
    const named = { ...emptyTrip(), name: "Phuket", seasons: [{ name: "", dates: "", adult: 900, child: null, single: null }], included: [{ label: "James Bond Island tour", state: "included" as const }] };
    expect(tripPreview(named).answer).toContain("with James Bond Island tour");
  });
  it("hands off instead of inventing a price", () => {
    expect(tripPreview({ ...emptyTrip(), name: "Bali Escape" }).answer).toBe("I'll check the price with the team and come back to you.");
  });
});
