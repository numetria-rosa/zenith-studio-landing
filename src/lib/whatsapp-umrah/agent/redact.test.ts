import { describe, expect, it } from "vitest";
import { redactPersonal } from "./redact";

describe("redactPersonal", () => {
  it.each([
    ["call me on 07700 900123 please", "call me on [phone removed] please"],
    ["my number is +44 7700 900123.", "my number is [phone removed]."],
    ["0044 7700 900123", "[phone removed]"],
    ["020 7946 0958", "[phone removed]"],
    ["mail me at aisha.khan@example.co.uk thanks", "mail me at [email removed] thanks"],
    ["I live at M1 4BT", "I live at [postcode removed]"],
    ["my name is Aisha Khan and we are 4", "my name is [name removed] and we are 4"],
    ["je m'appelle Karim, nous sommes 3", "je m'appelle [name removed], nous sommes 3"],
    ["رقمي ٠٧٧٠٠٩٠٠١٢٣", "رقمي [phone removed]"],
  ])("%s", (input, expected) => expect(redactPersonal(input)).toBe(expected));

  it("leaves prices, dates, party sizes and ordinary words alone", () => {
    for (const text of ["How much is GBP 1,450 for 2 adults and 1 child?", "We travel 12/03/2027 for 7 nights", "The deposit is 200 per person", "this is great, 3 950 euros", "Ramadan 2027 from Manchester"]) expect(redactPersonal(text)).toBe(text);
  });
});
