import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { createSessionForUser } from "@/lib/session";
import { UI_LANG_COOKIE, isUiLang } from "@/lib/whatsapp-umrah/ui-lang";
import { claimDestination } from "@/lib/whatsapp-umrah/claim-destination";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/* Whop's hosted checkout redirects the buyer's browser here with
   ?status=success&payment_id=pay_XXX (confirmed against Whop's own docs -
   status is always present, payment_id only on success). This is the other
   half of the webhook's createPurchaseClaim(): the webhook is the trusted
   write path (signature-verified), this route only ever reads what it
   already wrote, keyed by the same Whop payment id. Set this URL as the
   plan's "Checkout redirect" in the Whop dashboard. */
export async function GET(request: NextRequest) {
  const response = await claim(request);
  // Zeen's country pages add &lang=fr and so on, so the dashboard opens in that language; the owner can change it there.
  const lang = new URL(request.url).searchParams.get("lang");
  if (isUiLang(lang) && !request.cookies.has(UI_LANG_COOKIE)) response.cookies.set(UI_LANG_COOKIE, lang, { path: "/", maxAge: 60 * 60 * 24 * 365, sameSite: "lax" });
  return response;
}

async function claim(request: NextRequest): Promise<NextResponse> {
  const { searchParams, origin } = new URL(request.url);
  const status = searchParams.get("status");
  const paymentId = searchParams.get("payment_id");

  // Zeen's checkout starts with a free trial, which takes no payment, so there may be no payment id to sign in with.
  // The webhook has emailed the buyer a link instead; say so rather than reporting a payment problem.
  if (!paymentId && searchParams.get("product") === "zeen" && status !== "error") {
    return NextResponse.redirect(new URL("/sign-in?notice=check_email", origin));
  }
  if (status !== "success" || !paymentId) {
    return NextResponse.redirect(new URL("/sign-in?error=payment", origin));
  }

  // The webhook and this redirect race each other off the same Whop event;
  // the browser often lands here first. A few short retries covers the
  // normal case without holding the buyer on a spinner for long.
  let claim = null;
  for (let attempt = 0; attempt < 6 && !claim; attempt++) {
    if (attempt > 0) await sleep(1000);
    claim = await db.purchaseClaim.findUnique({ where: { paymentId } });
  }

  // A Zeen trial takes no money, so its payment event can come late or not at all; a new buyer has no password to be sent to.
  if (!claim && searchParams.get("product") === "zeen") {
    return NextResponse.redirect(new URL("/sign-in?notice=check_email", origin));
  }
  if (!claim || claim.expiresAt < new Date()) {
    return NextResponse.redirect(new URL("/sign-in?error=claim_expired", origin));
  }

  if (!claim.claimedAt) {
    await db.purchaseClaim.update({ where: { id: claim.id }, data: { claimedAt: new Date() } });
  }

  await createSessionForUser(claim.userId);

  // Service buyers go straight to their dashboard (its first-visit popup
  // asks for their details); the webhook created the project in the same
  // transaction as this claim. WhatsApp Umrah buyers go to their agency
  // dashboard the same way (webhook's provisionWaAgency + this route's own
  // createPurchaseClaim call, both in handlePaymentSucceeded's WA branch);
  // when a buyer has both, the newest purchase wins. Course buyers keep the
  // /welcome page.
  const [project, waMembership] = await Promise.all([
    db.serviceProject.findFirst({ where: { userId: claim.userId }, orderBy: { createdAt: "desc" }, select: { id: true, createdAt: true } }),
    db.waMembership.findFirst({ where: { userId: claim.userId }, orderBy: { createdAt: "desc" }, select: { agencyId: true, createdAt: true, agency: { select: { vertical: true } } } }),
  ]);
  const destination = claimDestination({ project, waMembership: waMembership && { ...waMembership, vertical: waMembership.agency.vertical } });
  return NextResponse.redirect(new URL(destination, origin));
}
