import { describe, expect, it } from "vitest";
import type { TripQuoteRequest } from "@/lib/whatsapp-umrah/agent/types";
import { emptyPackage } from "./kb/package";
import { emptyTrip, tripToText, type TripFields } from "./kb/trip";
import { byName, childRange, asksGroupPrice, depositCheck, depositPrompt, exactQuoteCheck, withoutGeneralDeposit, fillRequest, monthAsked, priceFollowUp, pricesIn, quotePrompt, quoteTrip, seasonPriceCheck, withFrom, withPackageName, writtenFiguresCheck, type PricedPackage, type PricedTrip } from "./trip-quote";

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
  it("are always named, once", () => {
    const q = quote({ childAges: [] });
    expect(quotePrompt(q)).toContain('call it "Bali Honeymoon for Two"');
    expect(withPackageName("It is £2,780.", q)).toBe("*Bali Honeymoon for Two*\n\nIt is £2,780.");
    expect(withPackageName("*Bali honeymoon for two* is £2,780.", q)).toBe("*Bali honeymoon for two* is £2,780.");
    expect(withPackageName("It is £3,210.", quote({}))).toBe("It is £3,210."); // a trip, not a package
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
    expect(exactQuoteCheck("The deposit is £200 per person, so £600 for the three of you.", q, "What would the deposit be for the 3 of us?")).toBeNull();
    expect(exactQuoteCheck("The deposit is £100 per person.", q, "What would the deposit be for the 3 of us?")?.guard).toBe("quote_missing");
    expect(exactQuoteCheck("The deposit is £200 per person.", q, "How much is Bali for the 3 of us?")?.guard).toBe("quote_missing");
    // Word for word: a real model left the total out of this one, 2026-12-25.
    expect(exactQuoteCheck("Adult price £1,190 each, child price £830, deposit £200 per person.", q, "How much is Bali for 2 adults and a 6 year old on 14 June, and what's the deposit?")?.guard).toBe("quote_missing");
    for (const only of ["How much is the deposit for 3 people?", "Combien coûte l'acompte pour 3 personnes ?", "Wie viel kostet die Anzahlung für 3 Personen?", "¿Cuánto es el depósito para 3 personas?", "Quanto costa l'acconto per 3 persone?"]) {
      expect(asksGroupPrice(only)).toBe(false);
      expect(exactQuoteCheck("£200 deposit per person.", q, only)).toBeNull();
    }
    expect(asksGroupPrice("What's the total and the deposit for 3 people?")).toBe(true);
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

describe("the trip's own deposit", () => {
  const maldives: PricedTrip = { id: "m1", fields: { ...emptyTrip(), name: "Maldives Overwater", destination: "Maldives", deposit: 500, seasons: [{ name: "Low", dates: "1 May to 31 Oct", adult: 3450, child: 2300, single: null }] } };
  const dubai: PricedTrip = { id: "d1", fields: { ...emptyTrip(), name: "Dubai City & Desert", destination: "Dubai, UAE", deposit: 150 } };
  const ski: PricedTrip = { id: "s1", fields: { ...emptyTrip(), name: "Val Thorens Ski Week", destination: "French Alps", deposit: 250 } };
  const guard = (reply: string, customerMessage = "And how much is the deposit?", history = "", all = [...trips, maldives, dubai]) => depositCheck(reply, all, packages, { history, customerMessage });
  const chat = "Customer: Tell me about the Maldives trip\nAI: Here are the details for the Maldives Overwater package:\n- Deposit: £500 per person, balance due 8 weeks before";
  const general = "The deposit is £200 per person, or 20% for trips over £3,000.";

  it("rejects the general rule for a trip that has its own, and says the right one", () => {
    // Word for word what the real model sent, 2026-12-25.
    expect(guard(general, undefined, chat)).toMatchObject({ guard: "wrong_deposit", detail: expect.stringContaining("Maldives Overwater, which has its own: 500 per person") });
    expect(guard(general, "How much is the deposit for the Maldives?")?.guard).toBe("wrong_deposit");
    expect(guard("The Maldives Overwater deposit is £200 per person.", "What do I pay now?")?.guard).toBe("wrong_deposit");
    expect(guard("L'acompte est de 200 £ par personne.", "Et l'acompte pour Dubai ?")?.guard).toBe("wrong_deposit");
    expect(guard("Maldives Overwater is £3,450 per person with a £200 deposit.")?.detail).toMatch(/^200 is not/);
    expect(guard("The deposit is £200 per person.", "What's the deposit for the Bali honeymoon package?")?.detail).toContain("400 for the group");
  });
  it("goes by the last trip talked about, and reads each line of a list for its own trip", () => {
    expect(guard("The deposit is £500 per person.", undefined, `${chat}\nCustomer: And Dubai?\nAI: Dubai City & Desert is 5 nights.`)?.detail).toContain("Dubai City & Desert");
    expect(guard("- Maldives Overwater: deposit £500 per person\n- Dubai City & Desert: deposit £500 per person")?.detail).toContain("150 per person");
  });
  it.each([
    [general, "How much is the deposit?", ""], // no trip meant
    ["The deposit is £500 per person.", "And the deposit?", chat],
    ["Maldives Overwater is £3,450 per person. The deposit is £500 per person, so your place is held.", "How much is it?", ""],
    ["Maldives Overwater is £3,450 per person, and a deposit holds your place.", "How much is it?", ""],
    ["Bali Escape has a deposit of £200 per person.", "And for Bali?", chat],
    ["The deposit for the Bali Honeymoon for Two package is £400 for the group.", "What's the deposit for the honeymoon package?", ""],
    [general, "What's the deposit for the ski trip in Val Thorens?", ""], // that trip states none
    ["Just a deposit; the balance is due 8 weeks before departure.", "Do I pay everything now?", chat],
    ["A stadium tour of Arsenal is £30 per person.", "Any extras?", chat],
  ])("allows: %s (%s)", (reply, message, history) => expect(guard(reply, message, history)).toBeNull());
  it("tells the model whose deposit it is before it answers, and only then", () => {
    const line = (customerMessage: string, history = "", all = [...trips, maldives, dubai, ski]) => depositPrompt(all, packages, "GBP", { history, customerMessage });
    expect(line("And how much is the deposit?", chat)).toContain("Maldives Overwater: £500 per person, balance due 8 weeks before.");
    expect(line("¿Cuánto es el depósito para Dubai?")).toContain("Dubai City & Desert: £150 per person");
    expect(line("What's the deposit for the Bali honeymoon package?")).toContain("£400 for the group");
    expect(line("Just a deposit for the ski week?", "", [maldives, dubai, ski])).toContain("Val Thorens Ski Week: £250 per person");
    expect(line("How much is the deposit?")).toBe(""); // no trip meant: the general answer is right
    expect(line("How long is the Maldives trip?")).toBe(""); // not about a deposit
    expect(line("And the deposit?", chat, [{ ...maldives, fields: { ...maldives.fields, deposit: null } }])).toBe(""); // that trip states none
  });
  it("takes the general amount out of what the model reads, and nothing else", () => {
    const kb = [
      { documentId: "m1", content: "Trip: Maldives Overwater\nDeposit: £500 per person, balance due 8 weeks before" },
      { documentId: "f1", content: "FAQ: How much is the deposit?\nAnswer (give this word for word): The deposit is £200 per person, or 20% for trips over £3,000. You can pay it by card.\nCategory: Payments" },
      { documentId: "f2", content: "FAQ: Is my deposit refundable?\nAnswer (give this word for word): Deposits are non-refundable." },
    ];
    expect(withoutGeneralDeposit(kb, [{ id: "m1" }]).map((c) => c.content)).toEqual([kb[0]!.content, "FAQ: How much is the deposit?\nYou can pay it by card.\nCategory: Payments", kb[2]!.content]);
  });
  it("doesn't take an ordinary word for a trip's name", () => {
    expect(guard(general, "Do I pay the deposit this week?", "", [maldives, dubai, ski])).toBeNull();
    expect(guard("L'acconto è di 200 £ a persona.", "Quanto costa l'acconto?", "", [maldives, { id: "c1", fields: { ...emptyTrip(), name: "Costa Rica Adventure", destination: "Costa Rica", deposit: 350 } }])).toBeNull();
    expect(guard(general, "What's the deposit for Val Thorens?", "", [maldives, dubai, ski])?.detail).toContain("250 per person");
  });
});

describe("the season's own price", () => {
  const dubai: PricedTrip = { id: "d1", fields: { ...emptyTrip(), name: "Dubai City & Desert", deposit: 150, seasons: [{ name: "Summer", dates: "1 May – 30 Sep", adult: 849, child: 620, single: 240 }, { name: "Winter", dates: "1 Oct – 30 Apr", adult: 1090, child: 790, single: 310 }] } };
  const all = [dubai, ...trips];
  const chat = "Customer: How much is Dubai?\nAI: *Dubai City & Desert* starts at £849 per person.";
  const guard = (reply: string, date: string | null = "March 2027", history = chat) => seasonPriceCheck(reply, all, { date, history, customerMessage: "" })?.guard ?? null;

  it("rejects another season's price for the date, and says the right one", () => {
    // Word for word what the real model sent, 2026-12-24.
    const f = seasonPriceCheck("The *Dubai City & Desert* package for 2 adults in March is £849 per person (adult, winter season).", all, { date: "March 2027", history: chat, customerMessage: "In March, 2 adults" });
    expect(f).toMatchObject({ guard: "wrong_season_price", detail: expect.stringContaining("1090 per adult and 790 per child") });
    expect(guard("It's £849 per person.")).toBe("wrong_season_price"); // the trip is only named earlier in the chat
    expect(guard("Dubai City & Desert is £1,090 per adult and £620 per child.")).toBe("wrong_season_price");
  });
  it("reads each line of a list for its own trip", () => {
    expect(guard("Options:\n- *Bali Escape*, £1,090 per person\n- *Dubai City & Desert*, £849 per person")).toBe("wrong_season_price");
    expect(guard("Options:\n- *Bali Escape*, £1,090 per person\n- *Dubai City & Desert*, £1,090 per person")).toBeNull();
  });
  it("rejects a price given the wrong season's name", () => {
    expect(guard("The *Dubai City & Desert* package starts at *£849 per person* (adult, winter season).", null)).toBe("wrong_season_price");
    expect(guard("Dubai City & Desert is £849 per person in summer.", null)).toBeNull();
  });
  it.each([
    ["Dubai City & Desert is £1,090 per adult and £790 per child, with a £150 deposit.", "March"],
    ["Dubai City & Desert is £849 per person.", "June"],
    ["Dubai City & Desert is £849 in summer and £1,090 in winter.", "March"],
    ["Dubai City & Desert starts at £849 per person.", null],
    ["Val Thorens Ski Week is £1,120 per person.", "March"],
    ["Dubai City & Desert is £849 per person.", "next year"],
  ])("allows: %s (%s)", (reply, date) => expect(guard(reply, date)).toBeNull());

  it("reads the month in every language, and never the word may", () => {
    expect(["In March, 2 adults", "en mars ?", "el 14 de junio", "am 14. Juni", "a marzo", "em março", "Mart ayında", "كم سعر رحلة دبي في شهر مارس", "مارچ میں", "in May", "14 may", "March please"].map(monthAsked)).toEqual(["march", "march", "14 june", "14 june", "march", "march", "march", "march", "march", "may", "14 may", "march"]);
    expect(["May I ask the price?", "hotel cerca del mar", "March or July?", "2 adults"].map(monthAsked)).toEqual([null, null, null, null]);
  });
  it("fills in what the customer said and the model left empty, never over a child", () => {
    const two = { adults: 2, children: 0, infants: 0 };
    expect(fillRequest(req({ adults: null, childAges: [], travelDate: null }), "march", two)).toMatchObject({ adults: 2, travelDate: "march" });
    expect(fillRequest(req({ adults: null, childAges: [6] }), "march", two)).toMatchObject({ adults: null, travelDate: "14 June" });
    expect(fillRequest(null, "march", two)).toBeNull();
  });
  it("knows a price question that is finished in a second message", () => {
    expect(priceFollowUp("In March, 2 adults", chat, all)).toBe("Dubai City & Desert");
    expect(priceFollowUp("March", "Customer: How much is Dubai for 2 adults?\nAI: When would you like Dubai City & Desert?", all)).toBe("Dubai City & Desert");
    expect(priceFollowUp("Is breakfast included?", chat, all)).toBeNull();
    expect(priceFollowUp("In March, 2 adults", "Customer: Do you do Dubai?\nAI: Yes, Dubai City & Desert.", all)).toBeNull(); // no price asked
    expect(priceFollowUp("In March, 2 adults", `${chat}\nAI: Or Bali Escape.`, all)).toBeNull(); // two trips: not certain
  });
});

describe("a price while there is no date", () => {
  const dubai: PricedTrip = { id: "d1", fields: { ...emptyTrip(), name: "Dubai City & Desert", seasons: [{ name: "Summer", dates: "1 May – 30 Sep", adult: 849, child: 620, single: 240 }, { name: "Winter", dates: "1 Oct – 30 Apr", adult: 1090, child: 790, single: 300 }] } };
  const say = (reply: string, over: Partial<Parameters<typeof withFrom>[3]> = {}) => withFrom(reply, [dubai, ...trips], packages, { date: null, history: "", language: "en", ...over });
  const same = (reply: string, over: Partial<Parameters<typeof withFrom>[3]> = {}) => expect(say(reply, over)).toBe(reply);

  it("says it starts there, word for word on what the real model sent (2026-12-25)", () => {
    expect(say("We have two honeymoon options for Bali:\n- *Bali Escape*, 7 nights, 4‑star hotel, £1,090 per person (adult).\n- *Bali Honeymoon for Two*, 7 nights, 4‑star hotel, £2,780 total for 2 adults (about £1,390 per paying person).\nWhen would you like to travel?"))
      .toBe("We have two honeymoon options for Bali:\n- *Bali Escape*, 7 nights, 4‑star hotel, from £1,090 per person (adult).\n- *Bali Honeymoon for Two*, 7 nights, 4‑star hotel, £2,780 total for 2 adults (about £1,390 per paying person).\nWhen would you like to travel?");
    expect(say("- *Bali Escape*, 7 nights, *£1,090 per person*\n- *Dubai City & Desert*, 5 nights, £849 per person\n- *Val Thorens Ski Week*, £1,120 per person"))
      .toBe("- *Bali Escape*, 7 nights, from *£1,090 per person*\n- *Dubai City & Desert*, 5 nights, from £849 per person\n- *Val Thorens Ski Week*, £1,120 per person"); // the ski week has one price
  });
  it.each<[Parameters<typeof withFrom>[3]["language"], string, string]>([
    ["en", "Bali is available for £1,090 per person.", "Bali is available from £1,090 per person."],
    ["fr", "Le prix est de £1,090 par personne.", "Le prix est à partir de £1,090 par personne."],
    ["es", "Cuesta £1,090 por persona.", "Cuesta desde £1,090 por persona."],
    ["de", "Die Reise kostet £1.090 pro Person.", "Die Reise kostet ab £1.090 pro Person."],
    ["it", "Il viaggio costa £1,090 a persona.", "Il viaggio costa a partire da £1,090 a persona."],
    ["pt", "O preço é de £1,090 por pessoa.", "O preço é a partir de £1,090 por pessoa."],
    ["sv", "Resan kostar £1,090 per person.", "Resan kostar från £1,090 per person."],
    ["tr", "Kişi başı fiyat £1,090.", "Kişi başı fiyat en az £1,090."],
    ["ar", "السعر £1,090 للشخص.", "السعر ابتداءً من £1,090 للشخص."],
    ["ur", "قیمت £1,090 فی شخص ہے۔", "قیمت کم از کم £1,090 فی شخص ہے۔"],
  ])("in %s", (language, before, after) => {
    expect(say(before, { language, asked: "Bali Escape" })).toBe(after);
    expect(say(after, { language, asked: "Bali Escape" })).toBe(after); // never twice
  });
  it("starts a sentence with a capital", () => expect(say("Yes, we do. £1,090 per person.", { asked: "Bali Escape" })).toBe("Yes, we do. From £1,090 per person."));
  it("knows the trip from the chat", () => expect(say("It's £1,090 per person.", { history: "Customer: Do you do Bali?\nAI: Yes, *Bali Escape*, 7 nights." })).toBe("It's from £1,090 per person."));
  it("knows the trip from a price only that trip has, word for word on what the real model sent in Spanish", () =>
    expect(say("El precio por persona es £849 (adulto) y £620 (niño). El depósito es £150 por persona, con saldo a pagar 8 semanas antes.", { language: "es" }))
      .toBe("El precio por persona es desde £849 (adulto) y £620 (niño). El depósito es £150 por persona, con saldo a pagar 8 semanas antes."));
  it("leaves every other reply alone", () => {
    same("Bali Escape is £1,090 per person.", { date: "14 March" }); // the price for their date
    same("Bali Escape is £1,190 per person.", { date: "June" });
    same("Bali Escape is £1,090 from January to March and £1,190 from April to June.");
    same("*Bali Escape* starts at *£1,090 per person*.");
    same("Bali Escape, from price: £1,090 per person.");
    same("Dubai City & Desert is £849 per person in summer.");
    same("Bali Escape, £1,090'dan başlayan fiyatlarla.", { language: "tr" });
    same("The deposit for Bali Escape is £200 per person.");
    same("It's £1,090 per person."); // no telling which trip
    same("For your budget of £1,090, Bali Escape in March would fit.");
    same("Bali Escape, à partir de seulement £1,090 par personne.", { language: "fr" });
  });
  it("counts a date outside every season as no date", () => expect(say("Bali Escape is £1,090 per person.", { date: "next year" })).toBe("Bali Escape is from £1,090 per person."));
});
