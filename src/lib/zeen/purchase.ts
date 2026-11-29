import { createHmac, timingSafeEqual } from "node:crypto";
import { db } from "@/lib/db";
import { getWhopClient } from "@/lib/whop";
import { createPasswordResetToken } from "@/lib/password-reset";
import { sendAdminAlert, sendPlainEmail } from "@/lib/outreach-mail";

/* What happens after a Zeen purchase has been saved (never inside the database transaction: these are network calls). */

export type ZeenPurchase = { email: string | null; name: string | null; agencyId: string; isNew: boolean; replacedMembershipId?: string };

/* The Upgrade button names its agency in the checkout metadata, which Whop copies to the payment and the membership
   (https://docs.whop.com/api-reference/checkout-configurations/create-a-checkout-configuration). A buyer can set metadata of
   their own on some checkouts, so ours is signed: only an id signed by this server is believed, and then the upgrade reaches
   that agency even if the buyer typed a different email at checkout. */
function sign(agencyId: string): string {
  const secret = process.env.WHOP_WEBHOOK_SECRET;
  if (!secret) throw new Error("WHOP_WEBHOOK_SECRET is not set");
  return createHmac("sha256", secret).update(`zeen-upgrade:${agencyId}`).digest("hex");
}

export const upgradeMetadata = (agencyId: string) => ({ zeenAgencyId: agencyId, zeenSig: sign(agencyId) });

/** The agency a signed upgrade checkout was made for, or null. */
export function upgradeAgencyIdFrom(metadata: unknown): string | null {
  const { zeenAgencyId: id, zeenSig: given } = (metadata && typeof metadata === "object" ? metadata : {}) as { zeenAgencyId?: unknown; zeenSig?: unknown };
  if (typeof id !== "string" || !id || typeof given !== "string") return null;
  const expected = Buffer.from(sign(id));
  const got = Buffer.from(given);
  return got.length === expected.length && timingSafeEqual(got, expected) ? id : null;
}

const siteUrl = () => (process.env.NEXT_PUBLIC_SITE_URL || process.env.SITE_URL || "https://zenith-studio.site").replace(/\/$/, "");

/** The welcome email. It is how a buyer gets in when checkout takes no payment, so it carries a set-password link. The link
    only ever goes to the buyer's own address. */
export function welcomeEmail(name: string | null, email: string, token: string | null): { subject: string; text: string } {
  const how = token
    ? `Set your password here (the link works once, for 1 hour):\n${siteUrl()}/sign-in/reset?token=${token}\n\nIf it has expired, choose "Forgot password?" on ${siteUrl()}/sign-in with this email address.`
    : `Sign in with this email address at ${siteUrl()}/sign-in. If you don't know your password, choose "Forgot password?".`;
  return {
    subject: "Welcome to Zeen: set up your AI travel advisor",
    text: `${name?.trim() || "Hello"},\n\nYour Zeen account is ready (${email}).\n\n${how}\n\nAfter signing in, the Overview page walks you through setup: accept the terms, add your trips and connect your WhatsApp number. Meta bills your WhatsApp messages to your own account, so add a payment method in Meta Business Suite.\n\nQuestions: hello@zenith-studio.site`,
  };
}

export async function afterZeenPurchase(p: ZeenPurchase): Promise<void> {
  if (p.replacedMembershipId) {
    try {
      // https://docs.whop.com/api-reference/memberships: at_period_end stops the next charge.
      await getWhopClient().memberships.cancel(p.replacedMembershipId, { cancellation_mode: "at_period_end" });
    } catch (e) {
      console.error("[zeen] could not cancel the replaced subscription", p.replacedMembershipId, e);
      await sendAdminAlert("Zeen: cancel an old subscription by hand", `Agency ${p.agencyId} has a new subscription, but the old one (${p.replacedMembershipId}) could not be cancelled. Cancel it in Whop, or the agency is billed twice.`).catch(() => {});
    }
  }
  if (!p.isNew || !p.email) return;
  try {
    const link = await createPasswordResetToken(p.email);
    const mail = welcomeEmail(p.name, p.email, link?.token ?? null);
    await sendPlainEmail(p.email, mail.subject, mail.text);
  } catch (e) {
    console.error("[zeen] welcome email failed", e);
  }
  const agency = await db.waAgency.findUnique({ where: { id: p.agencyId }, select: { subscription: { select: { plan: true, trialEndsAt: true } } } });
  await sendAdminAlert("New Zeen travel agency", `${p.email} just signed up for Zeen (${agency?.subscription?.plan ?? "plan unknown"}${agency?.subscription?.trialEndsAt ? ", free trial" : ""}). Agency ${p.agencyId}.`).catch(() => {});
}
