import { describe, expect, it } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { ZEEN_BUSINESS, ZEEN_PACK_PRICE, ZEEN_TRIAL, zeenPlan, zeenYearlyPrice } from "@/lib/zeen/plans";
import { LANGUAGES } from "@/lib/whatsapp-umrah/agent/types";
import { SENSITIVE_DATA_REPLIES, HOLDING_MESSAGES } from "@/lib/whatsapp-umrah/agent/fixed-replies";
import { checkoutName, ENGAGE_TARGET } from "@/lib/demo-events";

/* Zeen's public page is hand-built HTML, so this fails if it drifts from what the product really sells. */
const html = readFileSync("public/demos/uk/zeen-travel-advisor.html", "utf8");
const starter = zeenPlan("STARTER");
const pro = zeenPlan("GROWTH");

describe("Zeen's public page", () => {
  it("is titled as the owner chose, and the landing page links to it", () => {
    expect(html).toContain("<title>WhatsApp AI Travel Advisor | Zeen</title>");
    const landing = readFileSync("src/app/[locale]/page.tsx", "utf8");
    expect(landing).toContain('name: "WhatsApp AI Travel Advisor | Zeen"');
    expect(landing).toContain('href="/demo/uk/zeen-travel-advisor"');
    expect(landing).not.toContain("WhatsApp AI Agent for Travel Agencies");
    expect(readFileSync("src/app/demo/[slug]/[serviceName]/route.ts", "utf8")).toContain('"zeen-travel-advisor": "uk/zeen-travel-advisor.html"');
  });
  it("has the walkthrough video, its picture and its subtitles, and opens it from the link in an email", () => {
    for (const f of html.match(/\/demos\/uk\/zeen\/zeen-walkthrough\.\w+/g)!) expect(existsSync(`public${f}`), f).toBe(true);
    expect(html).toContain("u.searchParams.has('video')");
    const words = readFileSync("public/demos/uk/zeen/zeen-walkthrough.vtt", "utf8");
    expect(words).toContain(`${["nine", "ten", "eleven", "twelve"][LANGUAGES.length - 9]} languages`);
    expect(ENGAGE_TARGET.test("video")).toBe(true);
  });
  it("has every section the Umrah page has", () => {
    for (const id of ["demo", "tour", "features", "languages", "setup", "pricing", "faq", "book"]) expect(html).toContain(`id="${id}"`);
  });
  it("sells the real plans: prices, replies, seats, catalogue, trial and extra replies", () => {
    for (const p of [starter, pro]) {
      expect(html).toContain(`<b>£${p.price.GBP}</b>`);
      expect(html).toContain(`Up to ${p.replies.toLocaleString("en-GB")} AI replies / month`);
      expect(html).toContain(`Up to ${p.catalogue} live trips &amp; group packages`);
    }
    expect(html).toContain("1 team seat");
    expect(html).toContain(`${pro.seats} team seats`);
    expect(html).toContain(`${ZEEN_TRIAL.days} days free · ${ZEEN_TRIAL.replies} AI replies`);
    expect(html).toContain(`Add 500 for £${ZEEN_PACK_PRICE.GBP}`);
  });
  it("says the prices are before VAT, as Whop adds it at checkout", () => expect(html).toContain("Prices are before VAT. If your agency is VAT registered, tick the box for buying as a business at checkout and enter your VAT number, and no VAT is added. If not, 20% UK VAT is added."));
  it("offers Zeen Business on request, with a form and no checkout", () => {
    const card = html.slice(html.indexOf('<span class="eyebrow m">Zeen Business'), html.indexOf('<div class="incl2"'));
    expect(card).toContain(`<b>£${ZEEN_BUSINESS.monthly.GBP}</b>`);
    expect(card).toContain(`<b>£${(ZEEN_BUSINESS.monthly.GBP * 10).toLocaleString("en-GB")}</b>`);
    expect(card).toContain(`Up to ${ZEEN_BUSINESS.replies.toLocaleString("en-GB")} AI replies / month`);
    expect(card).toContain(`${ZEEN_BUSINESS.seats} team seats`);
    expect(card).toContain(`Up to ${ZEEN_BUSINESS.catalogue} live trips and group packages`);
    expect(card).toContain("Request Zeen Business");
    expect(card).not.toContain("whop.com");
  });
  it("compares the plans row by row, with the numbers and the differences the product enforces", () => {
    const row = (feature: string) => html.match(new RegExp(`<tr[^>]*><th scope="row">${feature}[^<]*</th><td>(.*?)</td><td>(.*?)</td><td>(.*?)</td></tr>`))!.slice(1).map((c) => (c.includes("Not included") ? false : c.includes(">Included<") ? true : c));
    expect(row("AI replies a month")).toEqual([starter.replies.toLocaleString("en-GB"), pro.replies.toLocaleString("en-GB"), ZEEN_BUSINESS.replies.toLocaleString("en-GB")]);
    expect(row("Team seats")).toEqual([String(starter.seats), String(pro.seats), String(ZEEN_BUSINESS.seats)]);
    expect(row("Live trips and group packages")).toEqual([String(starter.catalogue), String(pro.catalogue), String(ZEEN_BUSINESS.catalogue)]);
    expect(row("Smart import")).toEqual([starter.smartImport, pro.smartImport, true]);
    // Only the limits, the team tools and Smart import differ.
    expect(html.match(/<tr class="cd">/g)).toHaveLength(6);
    expect(html.match(/<td><span class="cn">Not included<\/span><\/td>/g)).toHaveLength(3);
  });
  it("offers Smart import on the Agency Pro card only", () => {
    const [starterCard, proCard] = html.slice(html.indexOf('<div class="plans">'), html.indexOf('<div class="incl2"')).split('<div class="pc alt">');
    expect(starterCard).not.toContain("Smart Knowledge");
    expect(proCard).toContain("Recommended");
    expect(proCard).toContain("Everything in Starter, plus:");
    expect(proCard).toContain("Smart Knowledge Base Import");
  });
  it("sends each plan to its own pound checkout, and no other", () => {
    // The pound checkout links created with the plans (docs/unit-economics.md).
    expect(html).toMatch(/data-plan="Starter" href="https:\/\/whop\.com\/checkout\/ch_znpSBYfSqqrpBlx\/"/);
    expect(html).toMatch(/data-plan="Agency Pro" href="https:\/\/whop\.com\/checkout\/ch_JWj6I98xItnZQGz\/"/);
    expect(html).toMatch(/data-plan="Starter yearly" href="https:\/\/whop\.com\/checkout\/ch_Sgy6U8USfnNyDo7\/"/);
    expect(html).toMatch(/data-plan="Agency Pro yearly" href="https:\/\/whop\.com\/checkout\/ch_VlDwYX3drBFie06\/"/);
    expect(new Set(html.match(/whop\.com\/checkout\/ch_\w+/g)).size).toBe(4);
    for (const [, id] of html.matchAll(/whop\.com\/checkout\/(ch_\w+)/g)) expect(checkoutName(id!)).toMatch(/^Zeen /);
    const docs = readFileSync("docs/unit-economics.md", "utf8");
    expect(docs).toContain("| Starter | GBP | https://whop.com/checkout/ch_znpSBYfSqqrpBlx/ |");
    expect(docs).toContain("| Agency Pro | GBP | https://whop.com/checkout/ch_JWj6I98xItnZQGz/ |");
    expect(docs).toContain("| Starter yearly | GBP | https://whop.com/checkout/ch_Sgy6U8USfnNyDo7/ |");
    expect(docs).toContain("| Agency Pro yearly | GBP | https://whop.com/checkout/ch_VlDwYX3drBFie06/ |");
  });
  it("shows the yearly prices behind a monthly or yearly switch, ten months for twelve", () => {
    expect(html).toContain('id="bill-m" checked');
    expect(html).toContain("Yearly, save 17%");
    for (const [plan, key] of [[starter, "STARTER"], [pro, "GROWTH"]] as const) {
      const year = zeenYearlyPrice(key, "GBP");
      expect(html).toContain(`<b>£${year}</b><span>/ year</span>`);
      expect(html).toContain(`2 months free: £${plan.price.GBP * 12 - year} less`);
    }
  });
  it("passes a partner's code on to the checkout, and ignores anything that isn't a username", () => {
    const script = html.match(/<script id="partner">([\s\S]*?)<\/script>/)![1];
    const checkout = (search: string) => {
      const link = { href: "https://whop.com/checkout/ch_znpSBYfSqqrpBlx/" };
      new Function("location", "document", script)({ search }, { querySelectorAll: () => [link] });
      return link.href;
    };
    expect(checkout("?a=jane_travel")).toBe("https://whop.com/checkout/ch_znpSBYfSqqrpBlx/?a=jane_travel");
    for (const bad of ["", "?a=", "?a=x%22%3E%3Cb", "?utm_source=x"]) expect(checkout(bad)).toBe("https://whop.com/checkout/ch_znpSBYfSqqrpBlx/");
  });
  it("shows ten languages and quotes the agent's real fixed replies", () => {
    expect(LANGUAGES).toHaveLength(10);
    expect(html.match(/<div class="lg">/g)).toHaveLength(10);
    expect(html).toContain(SENSITIVE_DATA_REPLIES.en);
    expect(html).toContain(HOLDING_MESSAGES.en);
  });
  it("shows the dashboard from screenshots that exist, and its tabs are counted by our visit tracker", () => {
    const shots = [...html.matchAll(/src="\/demos\/uk\/zeen\/([a-z]+)\.webp"/g)].map((m) => m[1]!);
    expect(shots).toEqual(["overview", "inbox", "leads", "knowledge", "unanswered", "simulator", "analytics", "settings"]);
    for (const s of shots) {
      expect(existsSync(`public/demos/uk/zeen/${s}.webp`)).toBe(true);
      expect(ENGAGE_TARGET.test(`view:${s}`)).toBe(true);
    }
  });
  it("explains the trial with the product's own numbers and a counter screenshot that exists", () => {
    const strip = html.slice(html.indexOf('id="trial"'), html.indexOf('<div class="plans">'));
    expect(strip).toContain(`${ZEEN_TRIAL.days} days, ${ZEEN_TRIAL.replies} free AI replies`);
    expect(strip).toContain(`up to ${ZEEN_TRIAL.replies} free AI replies`);
    expect(strip).toContain(`out of your ${ZEEN_TRIAL.replies}`);
    expect(strip).toContain("/demos/uk/zeen/trial-counter.webp");
    expect(existsSync("public/demos/uk/zeen/trial-counter.webp")).toBe(true);
  });
  it("carries nothing over from the Umrah page, and says it is not affiliated with Meta", () => {
    expect(html).not.toMatch(/Haram|pilgrim|Ramadan|£49|waitlist|Imran/i);
    expect(html.match(/Umrah/g)).toHaveLength(1); // the one trip type it covers
    expect(html).toContain("WhatsApp is a trademark of Meta. Zenith Studio is not affiliated with Meta.");
    expect(html).not.toContain("—");
  });
});

describe("the services page", () => {
  const services = readFileSync("public/services-catalog.html", "utf8");
  it("shows Zeen where the Umrah agent's card was, linking to Zeen's page at the real starting price", () => {
    expect(services.match(/WhatsApp AI Travel Advisor \| Zeen/g)).toHaveLength(2); // the summary card and the full card
    expect(services).toContain('href="/demo/uk/zeen-travel-advisor" data-link="zeen"');
    expect(services).toContain('href="#svc-zeen" data-jump="zeen"');
    expect(services).toContain('id="svc-zeen"');
    expect(services).toContain(`<b>£${starter.price.GBP}</b><span>/month</span>`);
    expect(services).not.toMatch(/umrah|WhatsApp AI Agent for Travel Agencies/i);
  });
});
