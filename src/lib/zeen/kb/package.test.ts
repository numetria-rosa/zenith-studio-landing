import { describe, expect, it } from "vitest";
import { adjustedTotal, bookedSeparately, cleanPackage, emptyPackage, packageCoverage, packagePreview, packageStepsComplete, packageToText, perPayingPerson, whoShort, whoText, withTrip, type PackageFields } from "./package";
import { emptyTrip, type TripFields } from "./trip";

const orlando = (): PackageFields => ({
  ...emptyPackage(),
  name: "Orlando Family Fun", group: "Family", adults: 2, children: 2, infants: 0, rooms: "1 family room (sleeps 4)", total: 4380, deposit: 400, travelWindow: "1 Jul – 31 Aug 2027", capacity: 10,
  adjustForExtra: true, extraAdult: 1300, extraChild: 890, extraInfant: 150, notIncluded: "Meals, fuel, theme-park parking",
  included: [{ label: "Return flights", on: true }, { label: "Family room", on: true }, { label: "4-park tickets", on: true }, { label: "Car hire", on: true }, { label: "Breakfast", on: false }],
});
const orlandoTrip = (): TripFields => ({ ...emptyTrip(), name: "Orlando Parks", destination: "Florida, USA", nights: 10, seasons: [{ name: "Standard", dates: "1 Jan – 30 Jun", adult: 1300, child: 890, single: 0 }, { name: "Summer", dates: "", adult: 1650, child: 1190, single: 0 }], infantPrice: 0 });

describe("the group price", () => {
  it("divides the total by adults and children; infants are free", () => {
    expect(perPayingPerson(orlando())).toBe(1095);
    const withInfants = { ...orlando(), infants: 3 };
    expect(perPayingPerson(withInfants)).toBe(1095);
    expect(perPayingPerson({ ...orlando(), total: null })).toBeNull();
  });
  it("words the group", () => {
    expect(whoText(orlando())).toBe("2 adults, 2 children");
    expect(whoText({ adults: 1, children: 1, infants: 1 })).toBe("1 adult, 1 child, 1 infant");
    expect(whoShort({ adults: 2, children: 2, infants: 0 })).toBe("2A · 2C");
  });
  it("prices the same group booked separately at the trip's from season", () => {
    expect(bookedSeparately(orlando(), orlandoTrip())).toBe(4380);
    expect(bookedSeparately(orlando(), null)).toBeNull();
    expect(bookedSeparately(orlando(), emptyTrip())).toBeNull();
  });
  it("adds each extra person, and refuses a smaller group or a missing price", () => {
    expect(adjustedTotal(orlando(), { adults: 3, children: 2, infants: 0 })).toBe(5680);
    expect(adjustedTotal(orlando(), { adults: 2, children: 3, infants: 1 })).toBe(4380 + 890 + 150);
    expect(adjustedTotal(orlando(), { adults: 1, children: 2, infants: 0 })).toBeNull();
    expect(adjustedTotal({ ...orlando(), extraAdult: null }, { adults: 3, children: 2, infants: 0 })).toBeNull();
  });
});

describe("coverage and steps", () => {
  it("is complete for a full package", () => {
    expect(packageCoverage(orlando()).every((c) => c.done || c.label === "Trip")).toBe(true);
    expect(packageStepsComplete(orlando())).toEqual([true, true, true, true, true, false]);
  });
  it("is empty for a new one", () => expect(packageCoverage(emptyPackage()).filter((c) => c.done).length).toBe(0));
});

describe("packageToText", () => {
  const text = packageToText(orlando(), "GBP", { name: "Orlando Parks", nights: 10 });
  it("spells out the totals, the per-person price and the extras", () => {
    for (const s of ["Package: Orlando Family Fun (Family)", "Based on trip: Orlando Parks, 10 nights", "£4,380 in total for 2 adults, 2 children, about £1,095 per paying person", "Each extra adult £1,300, each extra child £890, each infant £150", "Deposit: £400 for the group, balance due 8 weeks before", "Included: Return flights, Family room, 4-park tickets, Car hire", "Not included: Meals, fuel, theme-park parking", "Infants under 2 travel free"]) expect(text).toContain(s);
  });
  it("leaves out the per-person line when asked", () => expect(packageToText({ ...orlando(), mentionPerPerson: false })).not.toContain("per paying person"));
  it("says nothing it was not given", () => expect(packageToText(emptyPackage())).not.toMatch(/Deposit|Price for the whole group|Included/));
});

describe("packagePreview", () => {
  it("quotes the total, the per-person price and what is included", () => {
    const p = packagePreview(orlando(), orlandoTrip());
    expect(p.question).toBe("Price for Florida in July, 2 adults and 2 kids?");
    expect(p.answer).toBe("Our Orlando Family Fun package is £4,380 in total for 2 adults and 2 children (about £1,095 each), with return flights, family room, 4-park tickets and car hire. Shall I check dates?");
  });
  it("hands off without a price", () => expect(packagePreview({ ...emptyPackage(), name: "X" }, null).bold).toBeNull());
});

describe("cleanPackage", () => {
  it("fixes types and keeps people in range", () => {
    const p = cleanPackage({ name: " Ski ", group: "Nope", adults: 0, children: "3", total: "£6,420", included: [{ label: "Chalet", on: true }, { label: "", on: true }], evil: 1 });
    expect(p).toMatchObject({ name: "Ski", group: "Couple", adults: 1, children: 3, total: 6420 });
    expect(p.included).toEqual([{ label: "Chalet", on: true }]);
    expect("evil" in p).toBe(false);
  });
});

describe("baggage", () => {
  const trip = (baggage: string): TripFields => ({ ...orlandoTrip(), baggage });
  it("reaches the text Zeen reads, only when given", () => {
    expect(packageToText(cleanPackage({ name: "Bali", baggage: " 23kg hold + 7kg cabin " }))).toContain("Baggage: 23kg hold + 7kg cabin");
    expect(packageToText(emptyPackage())).not.toContain("Baggage");
  });
  it("is filled in from the chosen trip and follows a change of trip", () => {
    const p = { ...emptyPackage(), ...withTrip(emptyPackage(), "a", trip("20kg"), null) };
    expect(p).toMatchObject({ tripRef: "a", baggage: "20kg" });
    expect(withTrip(p, "b", trip("30kg"), trip("20kg")).baggage).toBe("30kg");
    expect(withTrip(p, null, null, trip("20kg"))).toEqual({ tripRef: null, baggage: "" });
  });
  it("keeps what the owner wrote", () => expect(withTrip({ ...emptyPackage(), baggage: "Hand luggage only" }, "b", trip("30kg"), trip("20kg")).baggage).toBe("Hand luggage only"));
});
