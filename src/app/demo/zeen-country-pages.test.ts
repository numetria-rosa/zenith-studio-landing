import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { COUNTRIES, PRICES } from "../../../scripts/zeen-pages/markets.mjs";
import whop from "../../../scripts/zeen-pages/whop.json";
import { SOLD_CURRENCIES, ZEEN_BUSINESS, ZEEN_PACK_PRICE, zeenPlan } from "@/lib/zeen/plans";
import { ZEEN_PACK_PLAN_IDS, zeenWhopPlan } from "@/lib/zeen/whop-ids";
import { marketForWhopPlanId } from "@/lib/whatsapp-umrah/whop-plans";
import { resolveTimezone } from "@/lib/whatsapp-umrah/timezone";
import { checkoutName } from "@/lib/demo-events";
import { HOLDING_MESSAGES, SENSITIVE_DATA_REPLIES } from "@/lib/whatsapp-umrah/agent/fixed-replies";
import { GET } from "./[slug]/[serviceName]/[market]/route";

/* Zeen's country pages are built files (scripts/build-zeen-country-pages.mjs): this fails if one sells the wrong price, currency or
   checkout, or if the UK page was edited and they were not rebuilt. */
const uk = readFileSync("public/demos/uk/zeen-travel-advisor.html", "utf8");
const page = (slug: string) => readFileSync(`public/demos/uk/zeen-countries/${slug}.html`, "utf8");
const digits = (s: string) => s.replace(/[^\d]/g, "");

describe("Zeen's prices per currency", () => {
  it("are the same on the pages as in the product", () => {
    for (const c of SOLD_CURRENCIES) expect(PRICES[c], c).toEqual({ plans: [zeenPlan("STARTER").price[c], zeenPlan("GROWTH").price[c], ZEEN_BUSINESS.monthly[c]], pack: ZEEN_PACK_PRICE[c] });
  });
  it("belong to plans the webhook knows, in the right currency, market and time zone", () => {
    for (const [name, id] of Object.entries(whop.plans)) {
      const currency = name.slice(-3) as (typeof SOLD_CURRENCIES)[number];
      if (name.startsWith("500")) { expect(ZEEN_PACK_PLAN_IDS[currency]).toBe(id); continue; }
      expect(zeenWhopPlan(id), name).toMatchObject({ currency, plan: name.startsWith("Starter") ? "STARTER" : "GROWTH", kind: name.startsWith("Pro upgrade") ? "upgrade" : "trial" });
      expect(!!zeenWhopPlan(id)!.yearly).toBe(name.includes("yearly"));
    }
    expect(["CAD", "AED", "SAR", "SEK"].map((c) => marketForWhopPlanId(whop.plans[`Starter ${c}` as keyof typeof whop.plans]))).toEqual([{ market: "CA", currency: "CAD" }, { market: "AE", currency: "AED" }, { market: "SA", currency: "SAR" }, { market: "SE", currency: "SEK" }]);
    expect(["AE", "SA", "EU", "SE"].map((m) => resolveTimezone(null, m))).toEqual(["Asia/Dubai", "Asia/Riyadh", "Europe/Paris", "Europe/Stockholm"]);
  });
});

describe.each(Object.entries(COUNTRIES))("Zeen's page for %s", (slug, c) => {
  const html = page(slug);
  const prices = PRICES[c.currency as keyof typeof PRICES];
  it("shows its own prices, and no pounds", () => {
    expect(html).not.toMatch(/£|\bpounds\b|{[A-Z]+}/);
    expect(html).not.toContain("UK VAT");
    const amounts = [...html.matchAll(/<div class="amt b[my]"><b>([^<]+)<\/b>/g)].map((m) => Number(digits(m[1]!)));
    expect(amounts).toEqual(prices.plans.flatMap((p) => [p, p * 10]));
    const saved = [...html.matchAll(/<p class="pfor by">([^<]+)<\/p>/g)].map((m) => digits(m[1]!));
    prices.plans.forEach((p, i) => expect(saved[i]).toContain(String(p * 2)));
  });
  it("sends each plan to this country's own four checkouts", () => {
    const links = Object.fromEntries([...html.matchAll(/data-plan="([^"]+)" href="(https:\/\/whop[^"]+)"/g)].map((m) => [m[1], m[2]]));
    const own = slug.slice(0, 2);
    expect(links).toEqual(Object.fromEntries(["Starter", "Starter yearly", "Agency Pro", "Agency Pro yearly"].map((t) => [t, whop.links[`${own} ${t}` as keyof typeof whop.links]])));
    for (const [plan, url] of Object.entries(links)) expect(checkoutName(url!.match(/ch_\w+/)![0])).toBe(`Zeen ${plan}${plan!.includes("yearly") ? "" : " monthly"} ${own.toUpperCase()}`);
  });
  it("has the UK page's structure, language, menu and real fixed replies", () => {
    const shape = (h: string) => h.replace(/<style>[\s\S]*?<\/style>|<track kind="subtitles"[^>]*>|<!--countries:menu-->[\s\S]*?<!--\/countries:menu-->/g, "").match(/<\/?[a-z]+\d?/g);
    expect(shape(html)).toEqual(shape(uk));
    expect(html).toMatch(new RegExp(`<html lang="${c.lang}-${c.region}"${c.lang === "ar" ? ' dir="rtl"' : ""}>`));
    expect(html.match(/<nav class="ccp"[\s\S]*?<\/nav>/)![0].match(/<a /g)).toHaveLength(24);
    expect(html).toContain(`href="/demo/uk/zeen-travel-advisor/${slug}" aria-current="page"`);
    const lang = c.lang as "en";
    expect(html).toContain(HOLDING_MESSAGES[lang]);
    expect(html).toContain(SENSITIVE_DATA_REPLIES[lang]);
    expect(html).not.toContain("—");
  });
  it("is served at its own address", async () => {
    const res = await GET(new Request(`http://localhost/demo/uk/zeen-travel-advisor/${slug}`), { params: Promise.resolve({ slug: "uk", serviceName: "zeen-travel-advisor", market: slug }) });
    expect(res.status).toBe(200);
    expect(await res.text()).toContain(`lang="${c.lang}-${c.region}"`);
  });
});

it("opens each European country in English first, with a switch to its own language", () => {
  const row = (html: string, id: string) => html.match(/<div class="r[ "][\s\S]*?<\/div>/g)!.find((r) => r.includes(`/${id}-en"`))!;
  const link = (r: string) => [...r.matchAll(/<a [^>]*?href="\/demo\/uk\/zeen-travel-advisor\/([\w-]+)"[^>]*>([^<]+)</g)].map((m) => [m[1], m[2], m[0].includes('class="on"')]);
  for (const [id, code] of [["es", "ES"], ["fr", "FR"], ["it", "IT"], ["de", "DE"], ["se", "SV"]] as const) {
    expect(link(row(uk, id)).map((l) => l[0])).toEqual([`${id}-en`, `${id}-en`, id]);
    expect(link(row(page(`${id}-en`), id)).slice(1)).toEqual([[`${id}-en`, "EN", true], [id, code, false]]);
    expect(link(row(page(id), id)).slice(1)).toEqual([[`${id}-en`, "EN", false], [id, code, true]]);
  }
});

it("has no page for a country that isn't sold to", async () => {
  for (const market of ["xx", "constructor", "../uk"]) expect((await GET(new Request("http://localhost/"), { params: Promise.resolve({ slug: "uk", serviceName: "zeen-travel-advisor", market }) })).status).toBe(404);
});

it("shows French subtitles on the walkthrough video, on the French page only, in step with the voice", () => {
  const track = 'src="/demos/uk/zeen/zeen-walkthrough-fr.vtt" default>';
  for (const slug of Object.keys(COUNTRIES)) expect(page(slug).includes(track), slug).toBe(slug === "fr");
  const times = (f: string) => readFileSync(`public/demos/uk/zeen/${f}.vtt`, "utf8").match(/^.* --> .*$/gm);
  expect(times("zeen-walkthrough-fr")).toEqual(times("zeen-walkthrough"));
});
