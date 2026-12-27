import { readdirSync, existsSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { placeOf, SECTIONS } from "./nav";

const pages = readdirSync(__dirname, { withFileTypes: true }).filter((d) => d.isDirectory() && existsSync(path.join(__dirname, d.name, "page.tsx"))).map((d) => `/admin/${d.name}`);

describe("admin menu", () => {
  it("has six places", () => expect(SECTIONS).toHaveLength(6));
  it("reaches every page (Settings is the card at the bottom)", () => {
    expect(pages.filter((p) => !placeOf(p))).toEqual(["/admin/settings"]);
  });
  it("links only to pages that exist", () => {
    for (const { href } of SECTIONS.flatMap((s) => s.tabs)) expect(["/admin", ...pages]).toContain(href);
  });
  it("does not confuse names that start the same", () => {
    expect(placeOf("/admin/zeen-business")!.section.label).toBe("Zeen Business");
    expect(placeOf("/admin/outreach-funnel")!.tab.label).toBe("Results");
    expect(placeOf("/admin/outreach/abc")!.tab.label).toBe("Other campaigns");
    expect(placeOf("/admin/projects/abc")!.tab.label).toBe("All clients");
  });
});
