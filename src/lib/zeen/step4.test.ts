import { describe, expect, it } from "vitest";
import { nextInTurn, recipientsOf } from "./assign";
import { inInboxTab, replyWindow, splitBold, splitPrices, startingTab, tabCounts } from "./inbox";
import { emptyPackage } from "./kb/package";
import { emptyTrip } from "./kb/trip";
import { leadFlag, shortMoney, stageAfterAgent, sumValue, travelStart, type FlagInput } from "./leads";
import { cleanPaymentUrl, paymentLinkMessage, pricePackage, priceTrip, quoteMessage, seasonFor } from "./quote";

const TZ = "Europe/London";
const now = new Date("2027-03-10T12:00:00Z");
const hours = (h: number) => new Date(now.getTime() + h * 3_600_000);
const base: FlagInput = { stage: "QUALIFIED", followUpAt: null, quoteExpiresAt: null, quoteSentAt: null, lastCustomerMessageAt: null, waiting: false, withZeen: false, travelDates: null };

describe("lead flags", () => {
  it("shows an expiring quote first", () => {
    expect(leadFlag({ ...base, stage: "QUOTE_SENT", quoteExpiresAt: hours(6), waiting: true }, TZ, now)?.text).toBe("Expires today");
    expect(leadFlag({ ...base, stage: "QUOTE_SENT", quoteExpiresAt: hours(-48) }, TZ, now)?.text).toBe("Quote expired");
  });
  it("then a waiting customer, then follow-ups", () => {
    expect(leadFlag({ ...base, waiting: true, followUpAt: hours(2) }, TZ, now)?.kind).toBe("needs_you");
    expect(leadFlag({ ...base, followUpAt: hours(2) }, TZ, now)?.text).toBe("Follow up 14:00");
    expect(leadFlag({ ...base, followUpAt: hours(-30) }, TZ, now)?.text).toBe("Follow up overdue");
    expect(leadFlag({ ...base, followUpAt: hours(72) }, TZ, now)?.text).toBe("Follow up 13 Mar");
  });
  it("calls a quiet quote quiet after two days", () => {
    expect(leadFlag({ ...base, stage: "QUOTE_SENT", quoteSentAt: hours(-72), lastCustomerMessageAt: hours(-50), quoteExpiresAt: hours(96) }, TZ, now)?.text).toBe("Quiet 2 days");
    expect(leadFlag({ ...base, stage: "QUOTE_SENT", quoteSentAt: hours(-20) }, TZ, now)).toBeNull();
  });
  it("counts down to a booked departure, and says when Zeen is still qualifying", () => {
    expect(leadFlag({ ...base, stage: "BOOKED", travelDates: "28 Mar 2027" }, TZ, now)?.text).toBe("Departs in 18 days");
    expect(leadFlag({ ...base, stage: "NEW", withZeen: true }, TZ, now)?.text).toBe("Zeen qualifying");
    expect(leadFlag({ ...base, stage: "LOST", waiting: true }, TZ, now)).toBeNull();
  });
});

describe("pipeline helpers", () => {
  it("moves only a new lead forward when the agent qualifies it", () => {
    expect(stageAfterAgent("NEW", "HOT")).toBe("QUALIFIED");
    expect(stageAfterAgent("NEW", "NEW")).toBe("NEW");
    expect(stageAfterAgent("QUOTE_SENT", "QUALIFIED")).toBe("QUOTE_SENT");
  });
  it("reads a travel date with or without a year", () => {
    expect(travelStart("14–21 Jun", now)?.toISOString().slice(0, 10)).toBe("2027-06-14");
    expect(travelStart("5 Jan", now)?.toISOString().slice(0, 10)).toBe("2028-01-05");
    expect(travelStart("Ramadan", now)).toBeNull();
  });
  it("totals and shortens money", () => {
    expect(sumValue([{ value: 1800 }, { value: null }, { value: 9600 }])).toBe(11400);
    expect(shortMoney(48200, "£")).toBe("£48.2k");
    expect(shortMoney(9600, "£")).toBe("£9,600");
  });
});

describe("inbox", () => {
  it("words the 24-hour window and closes it", () => {
    expect(replyWindow(hours(-3), now).label).toBe("Free reply window · 21h left");
    expect(replyWindow(hours(-23.5), now).label).toBe("Free reply window · 30m left");
    expect(replyWindow(hours(-24), now).open).toBe(false);
    expect(replyWindow(null, now).open).toBe(false);
  });
  const list = [
    { id: "a", status: "HUMAN" as const, waiting: true, assigneeId: "me" },
    { id: "b", status: "HUMAN" as const, waiting: false, assigneeId: "me" },
    { id: "c", status: "AI" as const, waiting: false, assigneeId: null },
    { id: "d", status: "HUMAN" as const, waiting: true, assigneeId: "sam" },
  ];
  it("sorts chats into the three tabs", () => {
    expect(tabCounts(list, "me")).toEqual({ needs: 2, mine: 2, zeen: 1 });
    expect(inInboxTab(list[3]!, "mine", "me")).toBe(false);
  });
  it("opens the tab holding the chat being looked at", () => {
    expect(startingTab(list, "me", "c")).toBe("zeen");
    expect(startingTab(list, "me", null)).toBe("needs");
  });
});

describe("round robin", () => {
  const team = [{ userId: "a", lastAssignedAt: hours(-1) }, { userId: "b", lastAssignedAt: null }, { userId: "c", lastAssignedAt: hours(-5) }];
  it("gives the next chat to whoever has waited longest", () => {
    expect(nextInTurn(team)?.userId).toBe("b");
    expect(nextInTurn(team.filter((m) => m.userId !== "b"))?.userId).toBe("c");
    expect(nextInTurn([])).toBeNull();
  });
  it("uses the chosen people, or everyone when none of them are on the team", () => {
    expect(recipientsOf(team, ["a"]).map((m) => m.userId)).toEqual(["a"]);
    expect(recipientsOf(team, ["gone"]).length).toBe(3);
    expect(recipientsOf(team, []).length).toBe(3);
  });
});

describe("quotes", () => {
  const trip = { ...emptyTrip(), seasons: [{ name: "Low", dates: "", adult: 1000, child: 700, single: null }], infantPrice: 100, deposit: 200 };
  it("prices a trip for the group, with the deposit per paying person", () => {
    expect(priceTrip(trip, 0, { adults: 2, children: 1, infants: 1 })).toEqual({ total: 2800, deposit: 600, note: null });
    expect(priceTrip({ ...trip, seasons: [] }, 0, { adults: 2, children: 0, infants: 0 }).total).toBeNull();
    expect(priceTrip({ ...trip, seasons: [{ ...trip.seasons[0]!, child: null }] }, 0, { adults: 1, children: 1, infants: 0 }).note).toMatch(/priced as adults/);
  });
  const pkg = { ...emptyPackage(), adults: 2, children: 2, total: 4380, deposit: 400, adjustForExtra: true, extraAdult: 1300, extraChild: 890, extraInfant: 150 };
  it("uses the group price for the package's own group and never guesses for another", () => {
    expect(pricePackage(pkg, { adults: 2, children: 2, infants: 0 }).total).toBe(4380);
    expect(pricePackage(pkg, { adults: 3, children: 2, infants: 0 }).total).toBe(5680);
    expect(pricePackage(pkg, { adults: 1, children: 2, infants: 0 }).total).toBeNull();
    expect(pricePackage({ ...pkg, adjustForExtra: false }, { adults: 3, children: 2, infants: 0 }).total).toBeNull();
  });
  it("writes the quote", () => {
    const m = quoteMessage({ firstName: "Emma", title: "Bali Escape", nights: 7, party: { adults: 2, children: 0, infants: 0 }, total: 2380, deposit: 400, included: ["Return flights", "Hotel"], validDays: 7, currency: "GBP", agencyName: "Bluewave Travel" });
    expect(m).toContain("Total: £2,380");
    expect(m).toContain("Deposit to book: £400");
    expect(m).toContain("held for 7 days");
  });
  it("accepts only a real https payment page", () => {
    expect(cleanPaymentUrl("https://pay.example.com/x")).toBe("https://pay.example.com/x");
    for (const bad of ["http://pay.example.com", "javascript:alert(1)", "https://user:pw@evil.com", "pay.example.com", "https://localhost"]) expect(cleanPaymentUrl(bad)).toBeNull();
    expect(paymentLinkMessage({ firstName: "Emma", amount: 400, what: "deposit", url: "https://pay.example.com/x", currency: "GBP", agencyName: "Bluewave" })).toContain("payment of £400 (deposit)");
  });
});

describe("prices in a reply", () => {
  it("puts each price in its own part and keeps the sentence", () => {
    const text = "Our Bali Escape is £1,190 per person, deposit $200. We fly 14 June.";
    const parts = splitPrices(text);
    expect(parts.filter((_, i) => i % 2)).toEqual(["£1,190 per person", "$200"]);
    expect(parts.join("")).toBe(text);
    expect(splitPrices("From AED 4,500 today")[1]).toBe("AED 4,500");
    expect(splitPrices("No price here, 2 adults.")).toEqual(["No price here, 2 adults."]);
  });
});

describe("the season a quote starts on", () => {
  const bali = [{ dates: "1 Jan – 31 Mar" }, { dates: "1 Apr – 30 Jun" }, { dates: "1 Jul – 31 Aug" }];
  it("follows the travel date", () => {
    for (const d of ["14 Jun", "14–21 Jun", "14 June 2027", "Jun", "June 2027"]) expect(seasonFor(bali, d)).toBe(1);
    expect(seasonFor(bali, "31 Mar")).toBe(0);
  });
  it("handles a season that runs over new year", () => {
    const s = [{ dates: "1 May – 31 Oct" }, { dates: "16 Dec – 5 Jan" }];
    expect(seasonFor(s, "20 Dec")).toBe(1);
    expect(seasonFor(s, "2 Jan")).toBe(1);
  });
  it("picks nothing rather than guess", () => {
    expect(seasonFor(bali, "Oct")).toBeNull();
    expect(seasonFor(bali, null)).toBeNull();
    expect(seasonFor(bali, "next summer")).toBeNull();
    expect(seasonFor(bali, "a decent week for 2 adults")).toBeNull();
    expect(seasonFor([{ dates: "1 May – 15 Sep" }, { dates: "16 Sep – 30 Apr" }], "Sep")).toBeNull();
    expect(seasonFor([{ dates: "1 Jun – 30 Jun" }, { dates: "10 Jun – 20 Jun" }], "14 Jun")).toBeNull();
    expect(seasonFor([{ dates: "Low" }, { dates: "Peak" }], "14 Jun")).toBeNull();
  });
  it("needs no choice when there is only one season", () => expect(seasonFor([{ dates: "" }], null)).toBe(0));
});

describe("WhatsApp bold", () => {
  it("drops the asterisks around bold text and leaves other asterisks alone", () => {
    expect(splitBold("The *Bali Escape* is *£1,190 per person*.")).toEqual(["The ", "Bali Escape", " is ", "£1,190 per person", "."]);
    expect(splitBold("2 * 3 * 4 and a lone * here")).toEqual(["2 * 3 * 4 and a lone * here"]);
  });
});
