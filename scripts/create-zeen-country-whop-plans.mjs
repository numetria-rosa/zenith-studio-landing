// One-off script (2026-12-24): the Whop plans and checkout links behind Zeen's country pages. Adds, to the hidden Zeen products,
// Canadian dollar, dirham and riyal plans (monthly, yearly, upgrade, reply pack) and yearly dollar and euro plans, then one
// checkout link per country page and plan. A plain run only PRINTS; --create creates them, once.
// Doc links and the reasons for one plan per currency are in create-zeen-whop-plans.mjs. Whop's currency list (aed, sar, cad):
// https://docs.whop.com/api-reference/plans/create-plan and node_modules/@whop/sdk/resources/shared.d.ts.
//
// Usage: node --env-file=.env scripts/create-zeen-country-whop-plans.mjs [--create]
// Everything created is written to scripts/zeen-pages/whop.json as it is made, so a run that stops halfway is continued, not repeated.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import Whop from "@whop/sdk";
import { COUNTRIES, PRICES } from "./zeen-pages/markets.mjs";

const MAIN = "prod_5V90IDjbMnB9o", PACKS = "prod_IFHRzlVggnyGb";
const RETURN = "https://zenith-studio.site/api/auth/claim?product=zeen";
const OUT = new URL("./zeen-pages/whop.json", import.meta.url);
const LIMITS = ["1,000 AI replies a month, 1 team seat, 15 live trips and group packages.", "2,500 AI replies a month, 3 team seats, 30 live trips and group packages."];
const TIER = ["Starter", "Agency Pro"];

// Made on 2026-11-29 (whop-ids.ts).
const made = existsSync(OUT) ? JSON.parse(readFileSync(OUT, "utf8")) : { plans: { "Starter USD": "plan_1eCrVq08vkyJk", "Starter EUR": "plan_nDRyBTv7pG4Fm", "Agency Pro USD": "plan_14n1rt8PuatXG", "Agency Pro EUR": "plan_FcakW16I6Kvfx" }, links: {} };
const save = () => writeFileSync(OUT, JSON.stringify(made, null, 2) + "\n");

const plans = [];
for (const [currency, { plans: monthly, pack }] of Object.entries(PRICES)) {
  if (currency === "GBP") continue;
  for (const i of [0, 1]) {
    plans.push({ key: `${TIER[i]} ${currency}`, currency, price: monthly[i], days: 30, trial: 3, description: LIMITS[i] });
    plans.push({ key: `${TIER[i]} yearly ${currency}`, currency, price: monthly[i] * 10, days: 365, trial: 3, description: `${LIMITS[i]} Billed yearly.` });
  }
  if (currency === "USD" || currency === "EUR") continue; // their upgrade and pack plans exist
  plans.push({ key: `Pro upgrade ${currency}`, currency, price: monthly[1], days: 30, description: LIMITS[1] });
  plans.push({ key: `500 replies ${currency}`, currency, price: pack, description: "500 more AI replies for Zeen. One-time, does not renew or expire." });
}
const links = Object.entries(COUNTRIES).filter(([, c]) => c.dashboard).flatMap(([slug, c]) => TIER.flatMap((t) => [t, `${t} yearly`]).map((t) => ({ key: `${slug} ${t}`, plan: `${t} ${c.currency}`, url: `${RETURN}&lang=${c.dashboard}` })));

const newPlans = plans.filter((p) => !made.plans[p.key]), newLinks = links.filter((l) => !made.links[l.key]);
for (const p of newPlans) console.log(`${p.key}: ${p.currency} ${p.price} ${p.days ? `every ${p.days} days` : "once"}${p.trial ? ", 3-day free trial" : ""}`);
console.log(`${newPlans.length} plans and ${newLinks.length} checkout links to create.`);
if (!process.argv.includes("--create")) process.exit(0);

const account_id = process.env.WHOP_COMPANY_ID;
if (!process.env.WHOP_API_KEY || !account_id) throw new Error("Missing WHOP_API_KEY or WHOP_COMPANY_ID");
const client = new Whop({ apiKey: process.env.WHOP_API_KEY });
const batches = async (items, fn) => { for (let i = 0; i < items.length; i += 5) await Promise.all(items.slice(i, i + 5).map(fn)); };
await batches(newPlans, async (p) => {
  const common = { account_id, release_method: "buy_now", currency: p.currency.toLowerCase(), visibility: "hidden", title: p.days ? `Zeen ${p.key}` : p.key, description: p.description, adaptive_pricing_enabled: false };
  const plan = await client.plans.create(p.days
    ? { ...common, product_id: MAIN, plan_type: "renewal", initial_price: 0, renewal_price: p.price, billing_period: p.days, ...(p.trial ? { trial_period_days: p.trial } : {}) }
    : { ...common, product_id: PACKS, plan_type: "one_time", initial_price: p.price, renewal_price: 0 });
  made.plans[p.key] = plan.id;
  save();
});
await batches(newLinks, async (l) => {
  const config = await client.checkoutConfigurations.create({ account_id, plan_id: made.plans[l.plan], redirect_url: l.url });
  made.links[l.key] = config.purchase_url;
  save();
});
// Read every plan back from Whop and compare it with what was meant.
let wrong = 0;
await batches(plans, async (p) => {
  const b = await client.plans.retrieve(made.plans[p.key]);
  const ok = b.currency === p.currency.toLowerCase() && (p.days ? b.renewal_price === p.price && b.billing_period === p.days && (b.trial_period_days ?? 0) === (p.trial ?? 0) : b.initial_price === p.price) && b.visibility === "hidden";
  if (!ok) { wrong++; console.log("MISMATCH", p.key, JSON.stringify({ currency: b.currency, initial: b.initial_price, renewal: b.renewal_price, days: b.billing_period, trial: b.trial_period_days, visibility: b.visibility })); }
});
console.log(`Read back ${plans.length} plans, ${wrong} different.`);
