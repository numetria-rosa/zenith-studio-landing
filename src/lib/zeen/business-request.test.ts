import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { BUSINESS_OPTIONS, businessAlertText, parseBusinessRequest } from "./business-request";

const good = { agencyName: "Test Travel", name: "Sam Lee", email: "Sam@Test.co.uk", website: "", teamSize: "4 to 10", trips: "31 to 100", whatsapp: "No", billing: "Yearly", contact: "0ybpwgct" };

describe("the Zeen Business request form", () => {
  it("accepts a complete request and lower-cases the email", () => {
    expect(parseBusinessRequest(good)).toMatchObject({ email: "sam@test.co.uk", contact: "0ybpwgct" });
  });
  it("refuses a missing name, a bad email, or a value that is not an option", () => {
    for (const bad of [{ agencyName: " " }, { name: "" }, { email: "sam" }, { teamSize: "999" }, { billing: undefined }]) expect(parseBusinessRequest({ ...good, ...bad })).toBeNull();
    expect(parseBusinessRequest(null)).toBeNull();
  });
  it("keeps typed text on one line and drops a made-up tracking code", () => {
    const r = parseBusinessRequest({ ...good, agencyName: "A\nBcc: x@y.z", contact: "<script>" })!;
    expect(r.contact).toBeNull();
    expect(businessAlertText(r)).toContain("Agency: A Bcc: x@y.z\nName:");
  });
  it("offers on the page exactly the options the server accepts", () => {
    const html = readFileSync("public/demos/uk/zeen-travel-advisor.html", "utf8");
    for (const [field, options] of Object.entries(BUSINESS_OPTIONS)) {
      const select = html.match(new RegExp(`<select name="${field}" required>([\\s\\S]*?)</select>`))![1]!;
      expect([...select.matchAll(/<option>([^<]+)<\/option>/g)].map((m) => m[1])).toEqual([...options]);
    }
  });
});
