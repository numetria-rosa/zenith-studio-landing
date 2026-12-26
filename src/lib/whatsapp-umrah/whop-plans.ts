import type { Prisma, PrismaClient, WaPlan } from "@prisma/client";
import { syncAgencyLive } from "./live";
import type { AgencyCurrency, PlanCurrency } from "./economics";
import { zeenWhopPlan } from "@/lib/zeen/whop-ids";
import { LANGUAGES } from "./agent/types";
import { ZEEN_TRIAL } from "@/lib/zeen/plans";

type Tx = PrismaClient | Prisma.TransactionClient;

/** Resolves a Whop plan id to the WA plan it grants. Starter and its
    Founding-offer variant (see scripts/create-whatsapp-umrah-whop-product.mjs)
    are the same WaPlan (STARTER) at two different prices - foundingOffer is
    tracked separately on WaSubscription, not as its own WaPlan value. */
export function waPlanForWhopPlanId(planId: string | null | undefined): { plan: WaPlan; foundingOffer: boolean; vertical?: "travel" } | null {
  if (!planId) return null;
  const zeen = zeenWhopPlan(planId);
  if (zeen) return { plan: zeen.plan, foundingOffer: false, vertical: "travel" };
  if (planId === process.env.WHATSAPP_UMRAH_STARTER_PLAN_ID) return { plan: "STARTER", foundingOffer: false };
  if (currencyForWhopPlanId(planId) !== "GBP") return { plan: "STARTER", foundingOffer: false };
  if (planId === process.env.WHATSAPP_UMRAH_FOUNDING_PLAN_ID) return { plan: "STARTER", foundingOffer: true };
  return null;
}

/** The Starter plan exists once per currency, each its own Whop plan on the same product (a plan has one currency and
    subscriptions can't use adaptive pricing: https://docs.whop.com/payments-and-billing/fees/adaptive-pricing). The UK
    plan is WHATSAPP_UMRAH_STARTER_PLAN_ID; the others are listed here, created by
    scripts/create-whatsapp-umrah-country-plans.mjs. Plan ids are public (they are in checkout links), so they live in
    code and the webhook needs no setup. Anything not listed is GBP. */
export const COUNTRY_STARTER_PLAN_IDS: Record<Exclude<PlanCurrency, "GBP">, string> = {
  USD: "plan_MhE10jwPePZ0C",
  CAD: "plan_EJqJLamM10oue",
  AUD: "plan_wUxGQaV27I2j0",
  ZAR: "plan_PBW3VzzefZNSU",
  EUR: "plan_JDrOfJnw6iWT7", // France, EUR 45 (scripts/create-whatsapp-umrah-fr-plans.mjs)
};

export function currencyForWhopPlanId(planId: string | null | undefined): AgencyCurrency {
  if (!planId) return "GBP";
  const zeen = zeenWhopPlan(planId);
  if (zeen) return zeen.currency;
  for (const [currency, id] of Object.entries(COUNTRY_STARTER_PLAN_IDS)) if (planId === id) return currency as PlanCurrency;
  return "GBP";
}

/** The market an agency signed up in, read from the Whop plan it first bought: UK/GBP, US/USD, CA/CAD, AU/AUD, ZA/ZAR, FR/EUR.
    Null when the agency has no Whop plan on record (for example one an admin created by hand), so no tag is shown
    rather than a wrong one. The extra-replies pack is priced in the same currency (extra-replies.ts). */
const MARKET_FOR_CURRENCY: Record<AgencyCurrency, string> = { GBP: "UK", USD: "US", CAD: "CA", AUD: "AU", ZAR: "ZA", EUR: "FR", AED: "AE", SAR: "SA", SEK: "SE" };
export function marketForWhopPlanId(planId: string | null | undefined): { market: string; currency: AgencyCurrency } | null {
  if (!planId) return null;
  const zeen = zeenWhopPlan(planId);
  // Zeen's euro plan is sold across Europe, so it names no single country.
  if (zeen) return { market: zeen.currency === "EUR" ? "EU" : MARKET_FOR_CURRENCY[zeen.currency], currency: zeen.currency };
  if (planId !== process.env.WHATSAPP_UMRAH_STARTER_PLAN_ID && currencyForWhopPlanId(planId) === "GBP") return null;
  const currency = currencyForWhopPlanId(planId);
  return { market: MARKET_FOR_CURRENCY[currency], currency };
}

function slugify(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

/** A Whop money field as a number. The older webhook versions send 39, the newer ones { amount: "39.00", currency: "usd", ... }
    (seen in a real sandbox trial, 2026-12-02), and without this the object compared as "not above zero": a real payment looked like a trial. */
export type WhopMoney = number | { amount?: string | number | null } | null | undefined;
export function whopAmount(value: WhopMoney): number | null {
  const n = typeof value === "object" && value !== null ? Number(value.amount) : value;
  return typeof n === "number" && Number.isFinite(n) ? n : null;
}

/** Whether a payment actually took money: the final total, after any discount. The subtotal only stands in if there is no total. */
export const moneyTaken = (payment: { total?: WhopMoney; subtotal?: WhopMoney }): boolean => (whopAmount(payment.total) ?? whopAmount(payment.subtotal) ?? 0) > 0;

/** New agency, first purchase: creates the WaAgency (ONBOARDING - inbound.ts
    only replies once status is LIVE, set when the owner connects WhatsApp),
    the owner's membership, and the subscription row together. Idempotent on
    whopMembershipId, the same guard used for services/courses, since Whop
    can send payment.succeeded and membership.activated for the same
    subscribe and either may arrive first or twice (at-least-once delivery). */
export async function provisionWaAgency(
  tx: Tx,
  params: {
    userId: string; userName: string | null; userEmail: string | null; whopMembershipId: string; whopPlanId: string; plan: WaPlan; foundingOffer: boolean;
    vertical?: "travel";
    /** Zeen: Whop says this membership is on a free trial, or a payment took nothing. */
    trialing?: boolean;
    /** Zeen: money was actually taken, which ends any trial. */
    paid?: boolean;
    /** Zeen: the agency a signed Upgrade checkout was made for (zeen/purchase.ts checks the signature). */
    upgradeAgencyId?: string | null;
  }
): Promise<{ isNew: boolean; agencyId: string; replacedMembershipId?: string }> {
  const travel = params.vertical === "travel";
  // A signup on a plan with a free trial starts on the trial limit, whatever status Whop sends, and only a payment that took
  // money lifts it: what Whop sends for a trial isn't fully documented, and a 100% code made it say "active" (2026-11-30).
  const onTrialPlan = travel && zeenWhopPlan(params.whopPlanId)?.kind === "trial";
  const trialEndsAt = travel && !params.paid && (onTrialPlan || params.trialing) ? new Date(Date.now() + ZEEN_TRIAL.days * 86_400_000) : null;
  const existing = await tx.waSubscription.findUnique({ where: { whopMembershipId: params.whopMembershipId }, select: { agencyId: true, status: true } });
  if (existing) {
    // A payment succeeding on a subscription that was past due (or cancelled and re-subscribed) restores it, and
    // an agency that billing paused goes live again once it is otherwise ready (see live.ts).
    if (existing.status !== "ACTIVE") await tx.waSubscription.update({ where: { agencyId: existing.agencyId }, data: { status: "ACTIVE" } });
    if (travel && params.paid) await tx.waSubscription.update({ where: { agencyId: existing.agencyId }, data: { trialEndsAt: null } });
    await syncAgencyLive(existing.agencyId, tx);
    return { isNew: false, agencyId: existing.agencyId };
  }

  // Zeen: an upgrade, or someone who already owns a travel agency buying again, keeps that agency and its data.
  if (travel) {
    const select = { id: true, subscription: { select: { whopMembershipId: true, status: true } } };
    const target =
      (params.upgradeAgencyId ? await tx.waAgency.findFirst({ where: { id: params.upgradeAgencyId, vertical: "travel" }, select }) : null) ??
      (await tx.waMembership.findFirst({ where: { userId: params.userId, role: "OWNER", agency: { vertical: "travel" } }, orderBy: { createdAt: "desc" }, select: { agency: { select } } }))?.agency;
    if (target) {
      // Read before the update below.
      const old = target.subscription;
      const replaced = old && old.status !== "CANCELLED" && old.whopMembershipId !== params.whopMembershipId ? old.whopMembershipId : null;
      const data = { whopMembershipId: params.whopMembershipId, whopPlanId: params.whopPlanId, plan: params.plan, status: "ACTIVE" as const, trialEndsAt };
      await tx.waSubscription.upsert({ where: { agencyId: target.id }, create: { agencyId: target.id, ...data }, update: data });
      await syncAgencyLive(target.id, tx);
      // The old subscription is returned so the caller can cancel it: left alone, the agency would be billed twice.
      return { isNew: false, agencyId: target.id, ...(replaced ? { replacedMembershipId: replaced } : {}) };
    }
  }

  const baseName = params.userName?.trim() || params.userEmail?.split("@")[0] || "New agency";
  const displayName = `${baseName}'s Travel Agency`;
  const slugBase = slugify(baseName) || "agency";
  const slug = `${slugBase}-${Date.now().toString(36)}${crypto.randomUUID().slice(0, 4)}`; // two buyers with one name can sign up in the same millisecond

  const agency = await tx.waAgency.create({
    data: {
      name: displayName,
      slug,
      status: "ONBOARDING",
      // A new Zeen agency has all ten languages on (the column's own default is the Umrah agent's four).
      ...(travel ? { vertical: "travel", agentSettings: { create: { agentName: "Zeen", languagesEnabled: [...LANGUAGES] } } } : {}),
      memberships: { create: { userId: params.userId, role: "OWNER" } },
      subscription: {
        create: {
          whopMembershipId: params.whopMembershipId,
          whopPlanId: params.whopPlanId,
          plan: params.plan,
          status: "ACTIVE",
          foundingOffer: params.foundingOffer,
          trialEndsAt,
        },
      },
    },
    select: { id: true },
  });
  return { isNew: true, agencyId: agency.id };
}

/** Payment failure or subscription cancellation: same "pause everything
    downstream" shape as handlePaymentFailed's service-side branch -
    inbound.ts refuses to reply once agency.status isn't LIVE, so this alone
    stops the agent without touching anything else. */
export async function pauseWaAgencyByMembership(tx: Tx, whopMembershipId: string, subscriptionStatus: "PAST_DUE" | "CANCELLED"): Promise<void> {
  const subscription = await tx.waSubscription.findUnique({ where: { whopMembershipId }, select: { agencyId: true } });
  if (!subscription) return;
  await tx.waSubscription.update({ where: { agencyId: subscription.agencyId }, data: { status: subscriptionStatus } });
  await tx.waAgency.update({ where: { id: subscription.agencyId }, data: { status: "PAUSED" } });
}
