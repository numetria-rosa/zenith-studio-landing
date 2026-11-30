import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { decodeSheet, readSheet, rowSummary, rowTitle, templateCsv } from "./import";
import { parseMoney } from "./money";
import type { FaqFields } from "./faq";
import type { PackageFields } from "./package";
import type { TripFields } from "./trip";

/* The import, run on the same three files used to test it by hand (docs/zeen-import-test-files). */
const file = (name: string) => readSheet(decodeSheet(new Uint8Array(readFileSync(`docs/zeen-import-test-files/${name}`))));
const byTitle = (r: ReturnType<typeof readSheet>, title: string) => r.rows.find((x) => rowTitle(x) === title)!;

describe("prices", () => {
  it.each([
    ["790,50", 790.5], ["540,00", 540], ["1.090,50", 1090.5], ["1 090,50", 1090.5], ["2 450,00", 2450], ["1.000", 1000], ["1,090", 1090], ["£1,090.50", 1090.5], ["12,345,678", 12345678], ["150 €", 150], ["1090.5", 1090.5],
  ])("reads %s as %s", (text, n) => expect(parseMoney(text)).toBe(n));
  it.each(["1,09,000", "1.09.000", "790,505,5", "from 900", "100 pp", "-5", "1.090.50"])("leaves %s unread rather than guessing", (text) => expect(parseMoney(text)).toBeNull());
});

describe("a correct file", () => {
  const r = file("1-correct-all-types.csv");
  it("reads all four types with nothing to check, and accepts a package listed before its trip", () => {
    expect(r.error).toBeUndefined();
    expect(r.skipped).toEqual([]);
    expect(r.rows.map((x) => [x.kind, x.issues])).toEqual([["package", []], ["trip", []], ["faq", []], ["info", []]]);
    expect(byTitle(r, "Rome Anniversary Package").raw.trip_name).toBe("Rome Long Weekend");
  });
  it("is what the downloadable template looks like too", () => expect(readSheet(templateCsv()).rows.every((x) => x.issues.length === 0)).toBe(true));
});

describe("a French spreadsheet saved the old Excel way", () => {
  const r = file("2-french-excel.csv");
  it("keeps accents and reads semicolons, decimal commas, nuits and étoiles", () => {
    expect(r.skipped).toEqual([]);
    expect(r.rows.map((x) => x.issues)).toEqual([[], [], []]);
    const trip = byTitle(r, "Séjour à Séville").fields as TripFields;
    expect(trip).toMatchObject({ destination: "Séville, Espagne", nights: 4, deposit: 150, description: "Quatre nuits au cœur de Séville." });
    expect(trip.hotels[0]).toMatchObject({ name: "Hôtel Élysée Jardín", stars: 4 });
    expect(trip.seasons[0]).toMatchObject({ adult: 790.5, child: 540 });
    expect(trip.airports).toEqual(["Paris Orly", "Lyon"]);
    expect(byTitle(r, "Forfait Famille Séville").fields as PackageFields).toMatchObject({ total: 2450, deposit: 1000, group: "Family" });
    expect((r.rows[2]!.fields as FaqFields).question).toBe("Proposez-vous une assurance annulation ?");
  });
  it("is also read when saved as CSV UTF-8 or as UTF-16 text", () => {
    const text = "type\tname\tprice_from_pp\ntrip\tSéville\t£900";
    for (const bytes of [Buffer.from(text, "utf8"), Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(text, "utf16le")])]) {
      expect(rowSummary(readSheet(decodeSheet(new Uint8Array(bytes))).rows[0]!)).toBe("from £900 · Row 2");
    }
  });
});

describe("a file with mistakes", () => {
  const r = file("3-mistakes.csv");
  const issues = (title: string) => byTitle(r, title).issues;
  it("names every cell it couldn't use", () => {
    expect(issues("Prague Winter Break")).toEqual(["Check nights", "Check stars", "Check deposit"]);
    expect(issues("Vienna Markets")).toEqual(["Needs a price"]);
    expect(issues("Oslo Stag Weekend")).toEqual(["Check group", "Check adults", "Trip not found"]);
    expect(issues("Do you offer gift vouchers?")).toEqual(["Needs an answer"]);
    expect(r.rows.filter((x) => rowTitle(x) === "Group bookings").map((x) => x.issues)).toEqual([["Check info type"], []]);
  });
  it("says which rows it left out", () => expect(r.skipped).toEqual([{ rowNumber: 7, reason: 'Unknown type "voyage"' }, { rowNumber: 8, reason: "No name" }]));
  it("notices cells pushed past the last column by an unquoted comma", () => {
    expect(readSheet("type,name,price_from_pp\ntrip,Bali,1,090").rows[0]!.issues).toEqual(["Check columns"]);
  });
});
