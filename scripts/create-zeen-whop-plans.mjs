// One-off script: creates Zeen's Whop products and plans. A plain run only PRINTS what it would create; nothing changes in
// Whop without --create.
//
// A Whop plan has one currency, and subscriptions can't use adaptive pricing
// (https://docs.whop.com/payments-and-billing/fees/adaptive-pricing), so each tier needs one plan per currency. The free trial
// is a property of the plan, trial_period_days (https://docs.whop.com/api-reference/variants/create-variant), and Whop itself
// stops the same person taking a second trial (https://docs.whop.com/manage-your-business/products/free-trials).
// Everything is hidden: reachable only through our own links.
//
// Usage: node --env-file=.env scripts/create-zeen-whop-plans.mjs            (preview)
//        node --env-file=.env scripts/create-zeen-whop-plans.mjs --create   (creates them, once)
// Then paste the printed ids into src/lib/zeen/whop-ids.ts, and the checkout links into the /zeen page.
// Prices and the trial length must match src/lib/zeen/plans.ts.

import { readFileSync } from "node:fs";
import Whop from "@whop/sdk";

const TRIAL_DAYS = 3;
const SITE_URL = (process.env.SITE_URL || "https://zenith-studio.site").replace(/\/$/, "");
// product=zeen tells /api/auth/claim to point a buyer to their email when a free trial returns no payment id.
const REDIRECT_URL = `${SITE_URL}/api/auth/claim?product=zeen`;

const TIERS = [
  { plan: "STARTER", name: "Starter", prices: { GBP: 39, USD: 49, EUR: 45 }, description: "1,000 AI replies a month, 1 team seat, 15 live trips and group packages." },
  { plan: "GROWTH", name: "Agency Pro", prices: { GBP: 79, USD: 99, EUR: 89 }, description: "2,500 AI replies a month, 3 team seats, 30 live trips and group packages." },
];
const PACK = { GBP: 15, USD: 19, EUR: 17 };

const PLANS = [
  ...TIERS.flatMap((t) => Object.entries(t.prices).map(([currency, price]) => ({ plan: t.plan, kind: "trial", currency, price, title: `Zeen ${t.name} ${currency}`, description: t.description, trial: TRIAL_DAYS }))),
  // Agency Pro without a trial, only for the Upgrade button.
  ...Object.entries(TIERS[1].prices).map(([currency, price]) => ({ plan: "GROWTH", kind: "upgrade", currency, price, title: `Zeen Pro upgrade ${currency}`, description: TIERS[1].description, trial: null })),
];

const create = process.argv.includes("--create");
// They were created on 2026-11-29. A second run would duplicate every product and plan.
if (create && /id: "plan_/.test(readFileSync(new URL("../src/lib/zeen/whop-ids.ts", import.meta.url), "utf8"))) {
  console.error("src/lib/zeen/whop-ids.ts already holds plan ids, so the plans exist. Nothing was created.");
  process.exit(1);
}
for (const p of PLANS) console.log(`${create ? "Creating" : "Would create"} ${p.title}: ${p.currency} ${p.price} every 30 days${p.trial ? `, ${p.trial}-day free trial` : ", no trial"}`);
for (const [currency, price] of Object.entries(PACK)) console.log(`${create ? "Creating" : "Would create"} 500 extra replies ${currency} ${price}, one-time`);
if (!create) {
  console.log(`\nPreview only: nothing was changed in Whop. Checkout will return to ${REDIRECT_URL}\nRun again with --create to create these.`);
  process.exit(0);
}

const apiKey = process.env.WHOP_API_KEY;
const companyId = process.env.WHOP_COMPANY_ID;
if (!apiKey || !companyId) {
  console.error("Missing WHOP_API_KEY or WHOP_COMPANY_ID. Run with: node --env-file=.env scripts/create-zeen-whop-plans.mjs --create");
  process.exit(1);
}
const client = new Whop({ apiKey });

const main = await client.products.create({ account_id: companyId, title: "Zeen: AI travel advisor", headline: "Your AI travel advisor for WhatsApp", description: "Zeen answers your travel agency's customers on WhatsApp from your own trips and prices, and hands chats to your team.", visibility: "hidden" });
const packs = await client.products.create({ account_id: companyId, title: "Zeen extra AI replies", headline: "500 more AI replies", description: "A one-time pack of 500 extra AI replies for Zeen. It does not renew and does not expire. Bought from your dashboard.", visibility: "hidden" });
console.log(`\nProducts: ${main.id} (Zeen), ${packs.id} (extra replies)\n\nZEEN_WHOP_PLANS:`);

const links = [];
for (const p of PLANS) {
  const plan = await client.plans.create({
    account_id: companyId, product_id: main.id, plan_type: "renewal", release_method: "buy_now", currency: p.currency.toLowerCase(), visibility: "hidden",
    title: p.title, description: p.description, initial_price: 0, renewal_price: p.price, billing_period: 30, adaptive_pricing_enabled: false,
    ...(p.trial ? { trial_period_days: p.trial } : {}),
  });
  console.log(`  { plan: "${p.plan}", currency: "${p.currency}", kind: "${p.kind}", id: "${plan.id}" },`);
  // The Upgrade button makes its own checkout; the public page needs a fixed link per trial plan that comes back to us.
  if (p.trial) {
    const config = await client.checkoutConfigurations.create({ account_id: companyId, plan_id: plan.id, redirect_url: REDIRECT_URL });
    links.push(`  ${p.title}: ${config.purchase_url}`);
  }
}

const packIds = [];
for (const [currency, price] of Object.entries(PACK)) {
  const plan = await client.plans.create({ account_id: companyId, product_id: packs.id, plan_type: "one_time", release_method: "buy_now", currency: currency.toLowerCase(), visibility: "hidden", title: `500 replies ${currency}`, description: "500 more AI replies for Zeen. One-time, does not renew or expire.", initial_price: price, renewal_price: 0, adaptive_pricing_enabled: false });
  packIds.push(`${currency}: "${plan.id}"`);
}
console.log(`\nZEEN_PACK_PLAN_IDS: { ${packIds.join(", ")} }\n\nCheckout links for the /zeen page:\n${links.join("\n")}`);
