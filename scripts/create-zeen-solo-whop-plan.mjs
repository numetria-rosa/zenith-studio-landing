// One-off script (2026-12-31): Zeen Solo in Whop, for independent agents, sold through partners only. Two hidden dollar plans on the
// hidden Zeen product, and one checkout link each. Same shape as create-zeen-country-whop-plans.mjs (doc links are there).
// A plain run only PRINTS; --create creates what solo-whop.json does not have yet, then reads everything back.
// Usage: node --env-file=.env scripts/create-zeen-solo-whop-plan.mjs [--create]
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import Whop from "@whop/sdk";

const PRODUCT = "prod_5V90IDjbMnB9o";
const RETURN = "https://zenith-studio.site/api/auth/claim?product=zeen&lang=en";
const OUT = new URL("./zeen-pages/solo-whop.json", import.meta.url);
const LIMITS = "For independent travel agents. 150 AI replies a month, 1 team seat, 5 live trips and group packages.";
const PLANS = [
  { key: "Solo USD", price: 15, days: 30, description: LIMITS },
  { key: "Solo yearly USD", price: 150, days: 365, description: `${LIMITS} Billed yearly.` },
];

const made = existsSync(OUT) ? JSON.parse(readFileSync(OUT, "utf8")) : { plans: {}, links: {} };
const save = () => writeFileSync(OUT, JSON.stringify(made, null, 2) + "\n");
for (const p of PLANS) console.log(`Zeen ${p.key}: USD ${p.price} every ${p.days} days, 3-day free trial, hidden. ${made.plans[p.key] ? "exists" : "to create"}`);
if (!process.argv.includes("--create")) process.exit(0);

const account_id = process.env.WHOP_COMPANY_ID;
if (!process.env.WHOP_API_KEY || !account_id) throw new Error("Missing WHOP_API_KEY or WHOP_COMPANY_ID");
const client = new Whop({ apiKey: process.env.WHOP_API_KEY });
for (const p of PLANS) {
  if (!made.plans[p.key]) {
    const plan = await client.plans.create({ account_id, product_id: PRODUCT, release_method: "buy_now", plan_type: "renewal", currency: "usd", visibility: "hidden", title: `Zeen ${p.key}`, description: p.description, adaptive_pricing_enabled: false, initial_price: 0, renewal_price: p.price, billing_period: p.days, trial_period_days: 3 });
    made.plans[p.key] = plan.id;
    save();
  }
  if (!made.links[p.key]) {
    made.links[p.key] = (await client.checkoutConfigurations.create({ account_id, plan_id: made.plans[p.key], redirect_url: RETURN })).purchase_url;
    save();
  }
  const b = await client.plans.retrieve(made.plans[p.key]);
  const ok = b.currency === "usd" && b.initial_price === 0 && b.renewal_price === p.price && b.billing_period === p.days && b.trial_period_days === 3 && b.visibility === "hidden";
  console.log(ok ? "OK" : "MISMATCH", p.key, b.id, JSON.stringify({ currency: b.currency, initial: b.initial_price, renewal: b.renewal_price, days: b.billing_period, trial: b.trial_period_days, visibility: b.visibility }), made.links[p.key]);
}
