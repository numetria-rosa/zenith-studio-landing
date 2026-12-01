import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { decodeSheet, parseCsv, readRows, readSheet } from "./import";
import { countsDays, headerRowIndex, mappedCells, mixesKinds, withoutDaysAsNights } from "./smart-import";
import { indexingWarning } from "./store";

/* The random spreadsheets used to test Smart import by hand (docs/zeen-import-test-files/smart-random). */
const file = (name: string) => parseCsv(decodeSheet(new Uint8Array(readFileSync(`docs/zeen-import-test-files/smart-random/${name}.csv`))));
const ALL = ["a-odd-trip-sheet", "b-spanish-packages", "c-chat-notes", "d-agency-info", "e-title-rows-above", "f-mixed-types", "g-staff-list"];

describe("headings", () => {
  it("are found under a title, and are the first row of every other file", () => {
    expect(ALL.map((n) => headerRowIndex(file(n)))).toEqual([0, 0, 0, 0, 2, 0, 0]);
    expect(file("e-title-rows-above")[2]).toEqual(["Holiday", "Nights", "Adult price", "Hotel"]);
  });
  it("keep the owner's own row numbers", () => {
    const cells = file("e-title-rows-above");
    const r = readRows(mappedCells("trip", ["name", "nights", "price_from_pp", "hotel"], cells.slice(2)), new Map(), 2);
    expect(r.rows.map((x) => [x.rowNumber, x.issues])).toEqual([[4, []]]);
  });
  it("are found under a title in a semicolon file, and in the template", () => {
    const semi = parseCsv("Price list 2027\nHoliday;Price;Nights\nBali;790,50;7");
    expect(semi.slice(headerRowIndex(semi))).toEqual([["Holiday", "Price", "Nights"], ["Bali", "790,50", "7"]]);
    const template = readSheet("My trips,,\n,,\ntype,name,price_from_pp\ntrip,Bali,900");
    // The empty row is dropped by the CSV reader, so the title counts as one row above.
    expect([template.error, template.rows[0]?.issues, template.rows[0]?.rowNumber]).toEqual([undefined, [], 3]);
  });
});

describe("days are not nights", () => {
  it.each([["How many days", []], ["Duration_days", []], ["Nombre de jours", []], ["Días", []], ["Tage", []], ["Giorni", []], ["Length", ["8 days"]]] as const)("%s counts days", (h, v) => expect(countsDays(h, [...v])).toBe(true));
  it.each([["Nights", []], ["Days / nights", []], ["Nuits", []], ["Length of stay", ["6 nights"]], ["Tag", []], ["Today's price", []], ["Holiday", []], ["Sunday departures only", []]] as const)("%s is left alone", (h, v) => expect(countsDays(h, [...v])).toBe(false));
  it("takes the odd trip sheet's days column off Nights, and nothing else", () => {
    const cells = file("a-odd-trip-sheet");
    const suggested = ["name", "destination", "nights", "price_from_pp", "child_price", "airports", "departures", "included", null, null];
    expect(withoutDaysAsNights(suggested, cells)).toEqual(["name", "destination", null, "price_from_pp", "child_price", "airports", "departures", "included", null, null]);
  });
});

describe("a mixed file", () => {
  it("is noticed from its kind column, and no single-kind file is", () => {
    expect(ALL.filter((n) => mixesKinds(file(n)))).toEqual(["f-mixed-types"]);
    expect(mixesKinds(parseCsv("Name,Trip type\nBali,Holiday\nRome,Tour"))).toBe(false);
  });
});

describe("when an item can't be indexed", () => {
  const raw = '429 {"detail":"You have not yet added your payment method ... https://dashboard.voyageai.com/"}';
  it("the owner is told plainly, never shown the service's own message", () => {
    const busy = indexingWarning("Payment methods", raw);
    expect(busy).toMatch(/saved as a draft.*Wait a minute/);
    for (const text of [busy, indexingWarning("X", "500 upstream exploded")]) expect(text).not.toMatch(/voyage|429|500|payment method \.\.\.|https|exploded/i);
  });
});
