import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { flipOne, lightCss } from "../../../scripts/build-zeen-light.mjs";

const UK = "public/demos/uk/zeen-travel-advisor.html";
const read = (f: string) => readFileSync(f, "utf8").replace(/\r/g, ""); // Windows checkouts add \r
describe("light mode", () => {
  it("is on every Zeen page, with the same switch", () => {
    const dir = "public/demos/uk/zeen-countries";
    for (const f of [UK, ...readdirSync(dir).map((x) => `${dir}/${x}`)]) {
      const html = read(f);
      expect(html.match(/data-theme-toggle/g), f).toHaveLength(1);
      expect(html, f).toContain('<script src="/brand/theme.js"></script>');
      expect(html, f).toContain('href="/brand/zeen-light.css"');
    }
  });
  it("has light colours made from the page as it is now (run scripts/build-zeen-light.mjs)", () => {
    expect(read("public/brand/zeen-light.css")).toBe(lightCss(read(UK)));
  });
  it("turns near-black white, white dark, and keeps see-through colours see-through", () => {
    expect(flipOne("#05060A")).toBe("rgb(255,255,255)");
    expect(flipOne("#fff")).toBe("rgb(18,20,43)");
    expect(flipOne("rgba(255,255,255,.10)")).toBe("rgba(18,20,43,0.1)");
  });
});
