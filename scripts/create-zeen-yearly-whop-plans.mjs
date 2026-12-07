// One-off script: adds Zeen's yearly pound plans (15% off 12 months) to the existing hidden Zeen product, each with the
// same 3-day trial and return address as the monthly ones (see create-zeen-whop-plans.mjs for the Whop doc links).
// A plain run only PRINTS what it would create; nothing changes in Whop without --create.
//
// Usage: node --env-file=.env scripts/create-zeen-yearly-whop-plans.mjs [--create]
// Then paste the printed ids into src/lib/zeen/whop-ids.ts and the checkout links into the Zeen page.

import { readFileSync } from "node:fs";
import Whop from "@whop/sdk";

const PRODUCT_ID = "prod_5V90IDjbMnB9o";
const REDIRECT_URL = `${(process.env.SITE_URL || "https://zenith-studio.site").replace(/\/$/, "")}/api/auth/claim?product=zeen`;
// 12 x the monthly price, less 15%. Must match ZEEN_YEARLY_GBP in src/lib/zeen/plans.ts.
const PLANS = [
  { plan: "STARTER", title: "Zeen Starter GBP yearly", price: 397.8, description: "1,000 AI replies a month, 1 team seat, 15 live trips and group packages. Billed yearly." },
  { plan: "GROWTH", title: "Zeen Agency Pro GBP yearly", price: 805.8, description: "2,500 AI replies a month, 3 team seats, 30 live trips and group packages. Billed yearly." },
];

const create = process.argv.includes("--create");
// A second run would duplicate the plans.
if (create && /yearly: true, id: "plan_/.test(readFileSync(new URL("../src/lib/zeen/whop-ids.ts", import.meta.url), "utf8"))) {
  console.error("src/lib/zeen/whop-ids.ts already holds yearly plan ids. Nothing was created.");
  process.exit(1);
}
for (const p of PLANS) console.log(`${create ? "Creating" : "Would create"} ${p.title}: GBP ${p.price} every 365 days, 3-day free trial`);
if (!create) process.exit(0);

const apiKey = process.env.WHOP_API_KEY;
const companyId = process.env.WHOP_COMPANY_ID;
if (!apiKey || !companyId) {
  console.error("Missing WHOP_API_KEY or WHOP_COMPANY_ID.");
  process.exit(1);
}
const client = new Whop({ apiKey });
for (const p of PLANS) {
  const plan = await client.plans.create({
    account_id: companyId, product_id: PRODUCT_ID, plan_type: "renewal", release_method: "buy_now", currency: "gbp", visibility: "hidden",
    title: p.title, description: p.description, initial_price: 0, renewal_price: p.price, billing_period: 365, adaptive_pricing_enabled: false, trial_period_days: 3,
  });
  const config = await client.checkoutConfigurations.create({ account_id: companyId, plan_id: plan.id, redirect_url: REDIRECT_URL });
  const back = await client.plans.retrieve(plan.id);
  console.log(`{ plan: "${p.plan}", currency: "GBP", kind: "trial", yearly: true, id: "${plan.id}" }  ${config.purchase_url}`);
  console.log("  read back:", JSON.stringify({ currency: back.currency, renewal_price: back.renewal_price, initial_price: back.initial_price, billing_period: back.billing_period, trial_period_days: back.trial_period_days, visibility: back.visibility, product: back.product?.id }));
}
