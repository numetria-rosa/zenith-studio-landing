import { getWhopClient } from "@/lib/whop";
import type { SoldCurrency } from "./plans";
import { upgradeMetadata } from "./purchase";
import { zeenUpgradePlanId } from "./whop-ids";

/** A Whop checkout for moving to Agency Pro, on the plan with no free trial. The agency's signed id rides in the metadata
    (see purchase.ts), so the webhook upgrades this agency and not a new one.
    https://docs.whop.com/api-reference/checkout-configurations/create-a-checkout-configuration */
export async function createZeenUpgradeCheckout(agencyId: string, currency: SoldCurrency, siteUrl: string): Promise<string> {
  const companyId = process.env.WHOP_COMPANY_ID;
  if (!companyId) throw new Error("WHOP_COMPANY_ID is not set");
  const planId = zeenUpgradePlanId(currency);
  if (!planId) throw new Error("The Agency Pro upgrade plan has not been set up in Whop yet");
  const config = await getWhopClient().checkoutConfigurations.create({
    account_id: companyId,
    mode: "payment",
    metadata: upgradeMetadata(agencyId),
    redirect_url: `${siteUrl.replace(/\/$/, "")}/zeen/${agencyId}/settings?upgraded=thanks`,
    plan_id: planId,
  });
  if (!config.purchase_url) throw new Error("Whop returned no checkout link");
  return config.purchase_url;
}
