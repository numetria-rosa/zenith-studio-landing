import { describe, expect, it } from "vitest";
import type { TripQuoteRequest } from "@/lib/whatsapp-umrah/agent/types";
import { emptyPackage } from "./kb/package";
import { emptyTrip, tripToText, type TripFields } from "./kb/trip";
import { byName, childRange, asksGroupPrice, exactQuoteCheck, pricesIn, quotePrompt, quoteTrip, writtenFiguresCheck, type PricedPackage, type PricedTrip } from "./trip-quote";

const bali: TripFields = {
  ...emptyTrip(), name: "Bali Escape", nights: 7,
  rooms: [{ name: "Deluxe double", supplement: 0, sleeps: 2 }, { name: "Pool villa", supplement: 320, sleeps: 4 }],
  seasons: [{ name: "Low", dates: "1 Jan – 31 Mar", adult: 1090, child: 760, single: 290 }, { name: "Shoulder", dates: "1 Apr – 30 Jun", adult: 1190, child: 830, single: 320 }, { name: "Peak", dates: "1 Jul – 31 Aug", adult: 1490, child: 1040, single: 380 }],
  infantPrice: 150, deposit: 200, childAges: "2–11",
  departures: [{ date: "14 Jun 2027", from: "Heathrow", seats: 12 }, { date: "28 Jun 2027", from: "Heathrow", seats: 1 }],
  extras: [{ name: "Ubud temple day tour", price: 65, per: "Person" }, { name: "Private airport transfer", price: 40, per: "Booking" }, { name: "Spa day", price: 90, per: "Room" }],
};
const trips: PricedTrip[] = [{ id: "t1", fields: bali }, { id: "t2", fields: { ...emptyTrip(), name: "Val Thorens Ski Week", seasons: [{ name: "Standard", dates: "3 Jan – 28 Mar", adult: 1120, child: 840, single: 260 }] } }];
const packages: PricedPackage[] = [{ id: "p1", fields: { ...emptyPackage(), name: "Bali Honeymoon for Two", tripRef: "t1", adults: 2, children: 0, infants: 0, total: 2780, deposit: 400 } }];

const req = (over: Partial<TripQuoteRequest> = {}): TripQuoteRequest => ({ trip: "Bali Escape", adults: 2, childAges: [6], childrenWithoutAge: null, travelDate: "14 June", room: null, extras: [], ...over });
const quote = (over: Partial<TripQuoteRequest> = {}, list = trips, packs = packages) => quoteTrip(req(over), list, packs, "GBP");
const total = (over: Partial<TripQuoteRequest> = {}) => { const q = quote(over); return q.kind === "ok" ? q.total : `${q.kind}: ${q.kind === "ask" ? q.need : q.kind === "team" ? q.why : ""}`; };
const withTrip = (patch: Partial<TripFields>, over: Partial<TripQuoteRequest> = {}) => quote(over, [{ id: "t1", fields: { ...bali, ...patch } }], []);

describe("the sums", () => {
  it("prices adults, a child and the deposit at the season of the date", () => {
    const q = quote();
    expect(q.kind === "ok" && [q.total, q.travellers]).toEqual([3210, 3]); // 2 x 1190 + 830
    expect(q.kind === "ok" && q.lines).toEqual([
      "Bali Escape, Shoulder season (1 Apr – 30 Jun), for 2 adults, 1 child (children's ages: 6)",
      "Adults: 2 x £1,190 = £2,380",
      "Children: £830",
      "Total: £3,210",
      "Deposit: £200 per person, £600 for 3",
      "Balance after the deposit: £2,610 (due 8 weeks before)",
    ]);
  });
  it("uses the child age range: under it is an infant, over it pays as an adult", () => {
    expect(total({ childAges: [1] })).toBe(2530); // 2380 + infant 150
    expect(total({ childAges: [12] })).toMatch(/3 adults on a twin-share/); // a 12 year old pays as an adult
    expect(total({ adults: 3, childAges: [12] })).toBe(4760); // 4 x 1190
  });
  it("adds a single supplement, a room supplement and extras", () => {
    expect(total({ adults: 1, childAges: [] })).toBe(1510); // 1190 + 320
    expect(total({ childAges: [], room: "pool villa", travelDate: "14 June" })).toBe(3020); // 2380 + 2 x 320, no package once a room changes
    expect(total({ extras: ["Ubud temple day tour", "private airport transfer"] })).toBe(3445); // 3210 + 3 x 65 + 40
  });
  it("changes with the season", () => {
    const alone = (travelDate: string) => { const q = quote({ travelDate, childAges: [] }, trips, []); return q.kind === "ok" ? q.total : q.kind; };
    expect([alone("10 February"), alone("14 June"), alone("August")]).toEqual([2180, 2380, 2980]);
  });
});

describe("a missing detail is asked for", () => {
  it.each([
    [{ adults: null }, "how many adults are travelling"],
    [{ childrenWithoutAge: 2, childAges: [] }, "the age of each child"],
    [{ travelDate: null }, "the travel date"],
    [{ travelDate: "sometime next year" }, "the exact travel date"],
  ])("%j", (over, need) => {
    const q = quote(over);
    expect(q.kind === "ask" && q.need).toBe(need);
    expect(quotePrompt(q)).toContain("NO TOTAL YET");
  });
});

describe("anything not priced clearly goes to the team", () => {
  const why = (q: ReturnType<typeof quote>) => (q.kind === "team" ? q.why : `NOT TEAM: ${q.kind}`);
  it.each([
    [{ travelDate: "10 October" }, /no single season/],
    [{ extras: ["Helicopter tour"] }, /extra that isn't priced/],
    [{ extras: ["Spa day"] }, /priced per room/],
    [{ room: "Penthouse" }, /room that isn't priced/],
    [{ childAges: [1], extras: ["Ubud temple day tour"] }, /infant is travelling/],
    [{ adults: 3, childAges: [] }, /twin-share/],
    [{ travelDate: "28 June", childAges: [] , adults: 2}, /seats left/],
    [{ room: "Deluxe double", childAges: [6] }, /sleeps 2/],
  ])("%j", (over, reason) => expect(why(quote(over))).toMatch(reason));
  it("covers the trip's own rules", () => {
    expect(why(withTrip({ handoffAll: true }))).toMatch(/every Bali Escape enquiry/);
    expect(why(withTrip({ askTeamGroups: true }, { adults: 8, childAges: [] }))).toMatch(/8 or more/);
    expect(why(withTrip({ priceBasis: "Per room" }))).toMatch(/Per room/);
    expect(why(withTrip({ minTravellers: 4 }))).toMatch(/at least 4/);
    expect(why(withTrip({ maxTravellers: 2 }))).toMatch(/at most 2/);
    expect(why(withTrip({ infantPrice: null }, { childAges: [1] }))).toMatch(/no infant price/);
    expect(why(withTrip({ childAges: "children welcome" }))).toMatch(/child age range/);
    expect(why(withTrip({ seasons: [{ name: "Shoulder", dates: "1 Apr – 30 Jun", adult: 1190, child: null, single: null }] }))).toMatch(/no child price/);
    expect(why(withTrip({ seasons: [{ name: "Shoulder", dates: "1 Apr – 30 Jun", adult: 1190, child: 830, single: null }] }, { adults: 1, childAges: [] }))).toMatch(/single supplement/);
    expect(why(withTrip({ handoffSpecialRooms: true }, { room: "Pool villa", childAges: [] }))).toMatch(/room upgrades/);
  });
  it("never prices a single season outside its dates", () => {
    expect(why(quote({ trip: "Val Thorens Ski Week", travelDate: "14 July", childAges: [] }))).toMatch(/outside the dates/);
    expect(quote({ trip: "Val Thorens Ski Week", travelDate: "14 January", childAges: [] }).kind).toBe("ok");
    expect(quote({ trip: "Val Thorens Ski Week", travelDate: null, childAges: [] }).kind).toBe("ask");
  });
});

describe("group packages", () => {
  it("come first when the group matches, at one price", () => {
    const q = quote({ childAges: [] });
    expect(q.kind === "ok" && [q.title, q.total, q.source.kind]).toEqual(["Bali Honeymoon for Two", 2780, "GROUP_PACKAGE"]);
    expect(q.kind === "ok" && q.lines).toContain("Balance after the deposit: £2,380 (due 8 weeks before)");
  });
  it("show the cheaper price of the trip on its own", () => {
    const q = quote({ childAges: [] });
    expect(q.kind === "ok" && q.lines.at(-1)).toBe("Without the package, Bali Escape on its own for the same people: £2,380 in total");
    expect(exactQuoteCheck("The package is £2,780, or £2,380 without it.", q)).toBeNull();
  });
  it("only apply on dates they run, and obey the trip's seats and rules", () => {
    const windowed = [{ id: "p1", fields: { ...packages[0]!.fields, travelWindow: "Apr – Oct 2027" } }];
    const feb = quote({ childAges: [], travelDate: "10 February" }, trips, windowed);
    expect(feb.kind === "ok" && [feb.title, feb.total]).toEqual(["Bali Escape", 2180]);
    expect(quote({ trip: "Bali Honeymoon for Two", childAges: [], travelDate: "10 February" }, trips, windowed).kind).toBe("team");
    expect(quote({ childAges: [], travelDate: "28 June" }, trips, windowed).kind).toBe("team");
    expect(quote({ childAges: [] }, [{ id: "t1", fields: { ...bali, handoffAll: true } }]).kind).toBe("team");
  });
  it("give way to the trip when extras are added, and go to the team for a different group or a past price", () => {
    expect(total({ childAges: [], extras: ["Private airport transfer"] })).toBe(2420);
    expect(quote({ trip: "Bali Honeymoon for Two", adults: 4, childAges: [] }).kind).toBe("team");
    expect(quoteTrip(req({ trip: "Bali Honeymoon for Two", childAges: [] }), trips, [{ id: "p1", fields: { ...packages[0]!.fields, validUntil: "2020-01-01" } }], "GBP").kind).toBe("team");
  });
});

describe("names", () => {
  it("find one trip, and never guess between two", () => {
    expect(quote({ trip: "bali" }, trips, []).kind).toBe("ok");
    expect(quote({ trip: "Paris" }).kind).toBe("none");
    expect(quote({ trip: null }).kind).toBe("none");
    expect(byName("ski", [{ n: "Alpine ski week" }, { n: "Ski chalet" }], (x) => x.n)).toBeNull();
    expect(byName("Dubai and Maldives getaway", [{ n: "Dubai & Maldives Getaway" }], (x) => x.n)).not.toBeNull();
    expect(childRange("2 to 11 years")).toEqual({ from: 2, to: 11 });
    expect(childRange("under 12")).toBeNull();
  });
});

describe("the reply can't carry the model's own sums", () => {
  const knowledge = tripToText(bali);
  const q = quote();
  const written = [knowledge, quotePrompt(q), "2 adults and a 6 year old on 14 June, budget £4,000"];
  const bad = (reply: string) => writtenFiguresCheck(reply, written)?.guard;

  it("allows figures from the knowledge base, the quote and the customer", () => {
    expect(bad("The total is *£3,210*, deposit £600. Adults are £1,190 per person. Within your £4,000. 14 June 2027.")).toBeUndefined();
  });
  it.each(["Your total is £3,200.", "That is £2,020 for two.", "In total 4570 pounds.", "Total: 3.999 €", "It comes to GBP 999.", "Just 77 € more."])("rejects an invented figure: %s", (reply) => expect(bad(reply)).toBe("calculated_by_ai"));
  it("rejects a sum when no quote was calculated", () => {
    expect(writtenFiguresCheck("Two adults come to £2,380.", [knowledge])?.guard).toBe("calculated_by_ai");
    expect(writtenFiguresCheck("It is £1,190 per person.", [knowledge])).toBeNull();
  });
  it("requires the calculated total, and no other price", () => {
    expect(exactQuoteCheck("Your total is £3,210 (£600 deposit).", q)).toBeNull();
    expect(exactQuoteCheck("Adults are £1,190 each.", q)?.guard).toBe("quote_missing");
    // £1,490 is a real price in the knowledge base, but it is not part of this quote.
    expect(exactQuoteCheck("Your total is £3,210. Peak would be £1,490.", q)?.guard).toBe("quote_mismatch");
    expect(exactQuoteCheck("Anything", { kind: "none" })).toBeNull();
  });
  it("reads prices written either side of the number", () => {
    expect(pricesIn("£1,190, 830 £, *€* 5 and AED 4,500 or 200 euros")).toEqual(["1190", "830", "4500", "200"]);
  });
});

describe("noticing a price question for a group", () => {
  it.each([
    "How much is Bali for 2 adults and a child?",
    "What's the price for 4 people in June?",
    "Total for 2 on 14 June?",
    "Combien pour 2 adultes ?",
    "¿Cuánto cuesta para 3 personas?",
    "Was kostet die Reise für 2 Erwachsene und ein Kind?",
    "Quanto costa per 2 adulti?",
    "Quanto custa para 2 adultos?",
    "2 yetişkin için fiyat nedir?",
    "كم سعر الرحلة لـ 2 بالغين؟",
    "2 افراد کی قیمت کیا ہے؟",
  ])("yes: %s", (message) => expect(asksGroupPrice(message)).toBe(true));
  it.each(["How much per adult?", "What's the price for 7 nights?", "We are 2 adults, which trips go to Bali?", "Is the deposit £200 per person?", "What does Bali cost?"])("no: %s", (message) => expect(asksGroupPrice(message)).toBe(false));
});

describe("the live test of 2026-11-30: Marrakech for 2 adults and 2 children", () => {
  const marrakech: TripFields = {
    ...emptyTrip(), name: "Marrakech City Escape", nights: 4, deposit: 100, childAges: "2–11", infantPrice: 60, departureMode: "fixed",
    seasons: [{ name: "All year", dates: "1 Jan – 31 Dec", adult: 549, child: 399, single: 150 }],
    departures: [{ date: "12 Mar 2027", from: "London Gatwick", seats: 10 }, { date: "9 Apr 2027", from: "Manchester", seats: 6 }],
  };
  const ask = (over: Partial<TripQuoteRequest> = {}) => quoteTrip({ trip: "Marrakech City Escape", adults: 2, childAges: [6, 9], childrenWithoutAge: null, travelDate: null, room: null, extras: [], ...over }, [{ id: "m1", fields: marrakech }], [], "GBP");
  it("prices a season that covers the whole year without asking for a date", () => {
    const q = ask();
    expect(q.kind === "ok" && [q.total, q.travellers]).toEqual([1896, 4]); // 2 x 549 + 2 x 399
    expect(q.kind === "ok" && q.lines).toContain("Deposit: £100 per person, £400 for 4");
  });
  it("still asks for a date when the season does not cover the year", () => {
    const q = quoteTrip({ trip: "Val Thorens Ski Week", adults: 2, childAges: [], childrenWithoutAge: null, travelDate: null, room: null, extras: [] }, trips, [], "GBP");
    expect(q.kind === "ask" && q.need).toBe("the travel date");
  });
  it("rejects a reply that gives no total and asks nothing, and accepts one that asks", () => {
    const q = quote({ travelDate: null });
    expect(exactQuoteCheck("The adult rate is £1,190 per person and the child rate is £830 per person.", q)?.guard).toBe("quote_question_missing");
    expect(exactQuoteCheck("To price it exactly I need the travel date. When would you like to go?", q)).toBeNull();
    expect(exactQuoteCheck("Pour calculer le prix, quelle est votre date de départ ?", q)).toBeNull();
  });
});
