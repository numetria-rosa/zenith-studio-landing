import { describe, expect, it } from "vitest";
import { parseCsv, readSheet, rowSummary, rowTitle, templateCsv, TEMPLATE_COLUMNS } from "./import";
import type { FaqFields } from "./faq";
import type { PackageFields } from "./package";
import type { TripFields } from "./trip";

describe("parseCsv", () => {
  it("reads quotes, commas, doubled quotes and line breaks inside a cell", () => {
    expect(parseCsv('a,"b,c","say ""hi""","line\nbreak"\r\nd,e,f,g')).toEqual([["a", "b,c", 'say "hi"', "line\nbreak"], ["d", "e", "f", "g"]]);
  });
  it("ignores a byte-order mark and blank lines", () => expect(parseCsv("﻿a,b\n\n,\nc,d\n")).toEqual([["a", "b"], ["c", "d"]]));
});

describe("template", () => {
  it("has one example row of each kind and reads back without a problem", () => {
    const { rows, skipped, error } = readSheet(templateCsv());
    expect(error).toBeUndefined();
    expect(skipped).toEqual([]);
    expect(rows.map((r) => r.kind)).toEqual(["trip", "package", "faq", "info"]);
    expect(rows.every((r) => r.issues.length === 0)).toBe(true);
    expect(templateCsv().split("\r\n")[0]).toBe(TEMPLATE_COLUMNS.join(","));
  });
});

describe("readSheet", () => {
  const head = TEMPLATE_COLUMNS.join(",");
  it("builds a trip with a price, flags one without", () => {
    const csv = `${head}\ntrip,Bali Escape,"Bali, Indonesia",Beach;Honeymoon,7,Resort,4,Breakfast,1090,760,200,London Heathrow;Manchester,14 Jun 2027;21 Jun 2027,Return flights;Hotel,Visa,,,,,,,,,,,,\ntrip,Santorini Sailing Week,,Cruise,7,,,,,,,,,,,,,,,,,,,,,,,`;
    const { rows } = readSheet(csv);
    const bali = rows[0]!.fields as TripFields;
    expect(bali).toMatchObject({ name: "Bali Escape", destination: "Bali, Indonesia", nights: 7, deposit: 200, airports: ["London Heathrow", "Manchester"], includesFlights: true, departureMode: "fixed" });
    expect(bali.seasons[0]).toMatchObject({ adult: 1090, child: 760 });
    expect(bali.included).toEqual([{ label: "Return flights", state: "included" }, { label: "Hotel", state: "included" }, { label: "Visa", state: "excluded" }]);
    expect(rows[0]!.issues).toEqual([]);
    expect(rows[1]!.issues).toEqual(["Needs a price"]);
    expect(rowSummary(rows[1]!)).toBe("7 nights · price cell is empty · Row 3");
  });
  it("links a package to a trip by name, and reads people and the total", () => {
    const csv = `${head}\npackage,Orlando Family Fun,,,,,,,,,400,,,Return flights,Meals,,Family,Orlando Parks,2,2,0,4380,,,,,,`;
    const { rows } = readSheet(csv, new Map([["orlando parks", "trip123"]]));
    expect(rows[0]!.fields as PackageFields).toMatchObject({ name: "Orlando Family Fun", group: "Family", tripRef: "trip123", adults: 2, children: 2, total: 4380, deposit: 400 });
    expect(rowSummary(rows[0]!)).toBe("2A 2C · £4,380 total · Row 2");
  });
  it("needs an answer for an FAQ", () => {
    const { rows } = readSheet(`${head}\nfaq,,,,,,,,,,,,,,,,,,,,,,Is my holiday ATOL protected?,,Protection & policies,,,`);
    expect(rowTitle(rows[0]!)).toBe("Is my holiday ATOL protected?");
    expect((rows[0]!.fields as FaqFields).category).toBe("Protection & policies");
    expect(rows[0]!.issues).toEqual(["Needs an answer"]);
  });
  it("skips unknown types and rows with no name, and says why", () => {
    const { rows, skipped } = readSheet(`${head}\nholiday,X,,,,,,,,,,,,,,,,,,,,,,,,,,\ntrip,,,,,,,,,,,,,,,,,,,,,,,,,,,`);
    expect(rows).toEqual([]);
    expect(skipped).toEqual([{ rowNumber: 2, reason: 'Unknown type "holiday"' }, { rowNumber: 3, reason: "No name" }]);
  });
  it("explains a file it cannot use", () => {
    expect(readSheet("name\nBali").error).toMatch(/"type" column/);
    expect(readSheet("type").error).toMatch(/no rows/);
  });
});

describe("baggage column", () => {
  it("is read for trips and packages", () => {
    const { rows } = readSheet("type,name,price_from_pp,total_price,baggage\ntrip,Bali,900,,23kg hold\npackage,Bali for two,,1800,Hand luggage only\n");
    expect(rows.map((r) => (r.fields as { baggage: string }).baggage)).toEqual(["23kg hold", "Hand luggage only"]);
  });
});
