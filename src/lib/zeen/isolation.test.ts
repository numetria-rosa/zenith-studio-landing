import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

/* Tenant isolation guard for the travel app: every page must check membership itself (a layout is not re-run on every navigation),
   and every server action must prove membership before it touches anything. */

const ROOT = "src/app/(dashboard)/zeen/[agencyId]";
const files: string[] = [];
const walk = (dir: string) => {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p);
    else files.push(p.split("\\").join("/"));
  }
};
walk(ROOT);

describe("travel app tenant isolation", () => {
  const pages = files.filter((f) => f.endsWith("/page.tsx"));
  it("finds the pages", () => expect(pages.length).toBeGreaterThan(10));
  it.each(pages)("%s checks that the signed-in person belongs to the agency", (page) => {
    expect(readFileSync(page, "utf8")).toMatch(/await requireTravelPage\(agencyId\)/);
  });

  const actionFiles = files.filter((f) => /\/(actions|importActions)\.ts$/.test(f));
  it("finds the action files", () => expect(actionFiles.length).toBeGreaterThanOrEqual(4));
  it.each(actionFiles)("%s: every exported action proves membership", (file) => {
    const src = readFileSync(file, "utf8");
    const bodies = src.split(/^export async function /m).slice(1);
    const exported = bodies.map((b) => b.slice(0, b.indexOf("(")));
    // An action may prove it itself, or hand straight to another action in the same file that does.
    const proves = (body: string) => /requireTravelMember\(agencyId\)|requireAgency\(agencyId\)|getOwnedAgency\(agencyId/.test(body);
    const direct = new Set(exported.filter((_, i) => proves(bodies[i]!)));
    const unproven = exported.filter((name, i) => !direct.has(name) && ![...direct].some((d) => new RegExp(`\b${d}\(agencyId`).test(bodies[i]!)));
    expect(unproven).toEqual([]);
  });
});
