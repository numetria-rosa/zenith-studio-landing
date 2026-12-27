import { describe, expect, it } from "vitest";
import { deliveryChanges } from "./outreach-delivery";

const c = (id: string, status = "queued") => ({ id, email: `${id}@agency.test`, status });
const s = (id: string, last_event: string) => ({ to: [`${id}@agency.test`], last_event });

describe("deliveryChanges", () => {
  it("fills in what arrived and what bounced, and leaves scheduled emails alone", () => {
    expect(deliveryChanges([c("a"), c("b"), c("c"), c("d")], [s("a", "delivered"), s("b", "bounced"), s("c", "scheduled"), s("x", "delivered")])).toEqual([
      { id: "a", status: "delivered" },
      { id: "b", status: "bounced" },
    ]);
  });
  it("lets a later bounce or complaint win, in any order", () => {
    expect(deliveryChanges([c("a", "delivered")], [s("a", "bounced"), s("a", "delivered")])).toEqual([{ id: "a", status: "bounced" }]);
    expect(deliveryChanges([c("a", "bounced")], [s("a", "delivered"), s("a", "complained")])).toEqual([{ id: "a", status: "complained" }]);
  });
  it("never turns a bounce back into a delivery, and writes nothing when nothing changed", () => {
    expect(deliveryChanges([c("a", "bounced"), c("b", "delivered")], [s("a", "clicked"), s("b", "opened")])).toEqual([]);
  });
  it("reads an address written with a name and capitals", () => {
    expect(deliveryChanges([c("a")], [{ to: ["Sam <A@Agency.test>"], last_event: "delivered" }])).toEqual([{ id: "a", status: "delivered" }]);
  });
});
