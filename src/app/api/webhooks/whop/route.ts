import type { NextRequest } from "next/server";
import { Prisma } from "@prisma/client";
import type { Payment, Membership } from "@whop/sdk/resources.js";
import { getWhopClient } from "@/lib/whop";
import { db } from "@/lib/db";
import { courseIdForWhopProductId, getCourse } from "@/lib/courses";
import { courseIdsForWhopBundleProductId } from "@/lib/bundles";
import { serviceKindForWhopPlanId, getService, SERVICES } from "@/lib/services";
import { generateStrongPassword, encryptPassword } from "@/lib/password";
import { createServiceProjectWithDefaults } from "@/lib/service-projects";
import { resolveProposalByWhopPlanId, classifyProposalPaymentLeg } from "@/lib/proposal-payments";
import { sendMetaPurchaseEvent } from "@/lib/meta-capi";
import { sendAdminAlert } from "@/lib/outreach-mail";
import { withLegacyFields } from "@/lib/whop-payload";
import { waPlanForWhopPlanId, moneyTaken, whopAmount,provisionWaAgency, pauseWaAgencyByMembership } from "@/lib/whatsapp-umrah/whop-plans";
import { isExtraRepliesPayment, recordExtraRepliesPayment } from "@/lib/whatsapp-umrah/extra-replies";
import { afterZeenPurchase, upgradeAgencyIdFrom, type ZeenPurchase } from "@/lib/zeen/purchase";

/* Zenith Lab - Whop webhook handler.
   Implements whop-checkout-links-and-webhooks.md §3.3/§3.7 exactly:
     - raw body passed to unwrap() BEFORE any JSON parsing (parsing first
       breaks signature verification)
     - unwrap() throws on a bad signature -> caught -> 400, payload never trusted
     - idempotent on Whop's `webhook-id` (at-least-once delivery, doc §3.7)
     - responds fast; this course's traffic doesn't yet need a queue/waitUntil */
export async function POST(request: NextRequest) {
  const rawBody = await request.text();
  const headers = Object.fromEntries(request.headers);

  const whop = getWhopClient();
  let event: Awaited<ReturnType<typeof whop.webhooks.unwrap>>;
  try {
    event = whop.webhooks.unwrap(rawBody, { headers });
  } catch (err) {
    console.error("[whop webhook] rejected - signature verification failed:", err);
    return new Response("invalid signature", { status: 400 });
  }

  try {
    // Idempotency + correctness together, atomically: the WebhookEvent insert
    // and the business-logic writes commit or roll back as one unit. If this
    // event id already exists, the insert conflicts immediately and nothing
    // below re-runs (a retried delivery reuses the same webhook-id - doc §3.7).
    // If business logic throws, the WHOLE transaction rolls back - including
    // the WebhookEvent row - so a genuine Whop retry can actually reprocess it,
    // rather than silently no-op'ing on a delivery we never actually handled.
    // The transaction's return value (course-purchase info for Meta, or
    // null) is used AFTER it commits, not inside it - a Meta API call has
    // no business holding a DB transaction open, and firing it only on the
    // success path (never inside the P2002-duplicate catch below) is what
    // keeps a retried webhook delivery from reporting the same sale twice.
    const purchaseForMeta = await db.$transaction(async (tx) => {
      await tx.webhookEvent.create({
        data: { id: event.id, type: event.type, payload: event as unknown as Prisma.InputJsonValue },
      });

      if (event.type === "payment.succeeded") {
        return await handlePaymentSucceeded(tx, withLegacyFields(event.data));
      } else if (event.type === "payment.failed") {
        await handlePaymentFailed(tx, withLegacyFields(event.data));
      } else if (event.type === "membership.activated") {
        return await handleMembershipActivated(tx, withLegacyFields(event.data));
      } else if (event.type === "membership.deactivated") {
        await handleMembershipDeactivated(tx, withLegacyFields(event.data));
      }
      // Every other subscribed-or-not event type is accepted and ignored -
      // the WebhookEvent row is still recorded for audit/debug visibility.
      return null;
    }, {
      // Prisma's default is 5 s: a slow database would then undo the whole signup and the buyer waits for Whop's retry.
      maxWait: 10_000,
      timeout: 20_000,
    });

    if (purchaseForMeta?.meta) {
      await sendMetaPurchaseEvent(purchaseForMeta.meta);
    }
    if (purchaseForMeta?.newServiceCustomer) {
      const { email, serviceName } = purchaseForMeta.newServiceCustomer;
      await sendAdminAlert(
        `New customer: ${serviceName}`,
        `${email} just bought ${serviceName} directly (no audit, no call) and their workspace was created automatically. Details at ${process.env.NEXTAUTH_URL || ""}/admin/projects`
      ).catch(() => {});
    }
    if (purchaseForMeta?.newCoursePurchase) {
      const { email, courseNames } = purchaseForMeta.newCoursePurchase;
      await sendAdminAlert(`New course sale: ${courseNames}`, `${email} just bought ${courseNames}.`).catch(() => {});
    }
    if (purchaseForMeta?.zeen) {
      await afterZeenPurchase(purchaseForMeta.zeen);
    }
    if (purchaseForMeta?.newWaAgencyCustomer) {
      const { email, agencyId } = purchaseForMeta.newWaAgencyCustomer;
      await sendAdminAlert(
        "New WhatsApp Umrah agency",
        `${email} just subscribed. Agency ${agencyId} needs its WhatsApp number connected - see CLAUDE.md's onboarding path (manual WABA connect until Embedded Signup is approved).`
      ).catch(() => {});
    }
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002" && (await db.webhookEvent.findUnique({ where: { id: event.id }, select: { id: true } }))) {
      // This exact delivery is already saved: the expected, correct outcome of at-least-once delivery (doc §3.7).
      // Any other unique-constraint clash rolled this event back, for example when two different events for one new
      // purchase arrive together, so it falls through to a 500 and Whop sends it again.
      return new Response("OK", { status: 200 });
    }
    console.error("[whop webhook] processing failed, will let Whop retry:", err);
    return new Response("processing failed", { status: 500 });
  }

  return new Response("OK", { status: 200 });
}

type Tx = Prisma.TransactionClient;

type MetaPurchaseInfo = Parameters<typeof sendMetaPurchaseEvent>[0];

/* What the transaction reports back for AFTER-commit side effects (Meta
   CAPI call, admin alert email) - both are network calls with no business
   holding the DB transaction open, same reasoning as the purchaseForMeta
   comment above. A payment reports at most one of these: course/bundle
   sales go to Meta, a brand-new service customer gets admin notified,
   never both since courseId/bundleCourseIds/serviceMatch are mutually
   exclusive branches. */
type PostCommitInfo = {
  meta?: MetaPurchaseInfo | null;
  newServiceCustomer?: { email: string; serviceName: string };
  newCoursePurchase?: { email: string; courseNames: string };
  newWaAgencyCustomer?: { email: string; agencyId: string };
  /** Zeen: the welcome email, our own alert, and cancelling a subscription this purchase replaced. */
  zeen?: ZeenPurchase;
};

async function handlePaymentSucceeded(tx: Tx, payment: Payment): Promise<PostCommitInfo | null> {
  // A pack of extra AI replies bought from the WhatsApp dashboard (src/lib/whatsapp-umrah/extra-replies.ts). It is a
  // one-time plan on its own product, identified by the metadata we put on the checkout, and only ever credits replies.
  if (isExtraRepliesPayment(payment.metadata)) {
    await recordExtraRepliesPayment(tx, payment);
    return null;
  }
  // WhatsApp Umrah's Starter/Founding subscription (see
  // scripts/create-whatsapp-umrah-whop-product.mjs) - also has no
  // product/course/service mapping, resolved by plan id.
  // membership.activated (below) provisions the
  // same agency idempotently if that event arrives first.
  const waPlanMatch = waPlanForWhopPlanId(payment.plan?.id);
  if (waPlanMatch) {
    const whopUserId = payment.user?.id ?? null;
    const email = payment.user?.email ?? null;
    const name = payment.user?.name ?? null;
    if (!email && !whopUserId) {
      console.error("[whop webhook] WA subscription payment.succeeded has no user id or email", payment.id);
      return null;
    }
    const user = await findOrCreateUser(tx, whopUserId, email, name);
    const membershipId = payment.membership?.id;
    if (!membershipId) {
      console.error("[whop webhook] WA subscription payment.succeeded has no membership id", payment.id);
      return null;
    }
    // Zeen's trial plans can report a payment of nothing when the trial starts: that is a trial, not a paid month.
    const paid = moneyTaken(payment);
    const { isNew, agencyId, replacedMembershipId } = await provisionWaAgency(tx, {
      userId: user.id,
      userName: user.name,
      userEmail: user.email,
      whopMembershipId: membershipId,
      whopPlanId: payment.plan!.id!,
      plan: waPlanMatch.plan,
      foundingOffer: waPlanMatch.foundingOffer,
      vertical: waPlanMatch.vertical,
      trialing: !paid,
      paid,
      upgradeAgencyId: upgradeAgencyIdFrom(payment.metadata),
    });
    // Same claim mechanism every other paid product uses (see
    // createPurchaseClaim's own comment) - without this, a buyer has no
    // password and /api/auth/claim has nothing to read when their browser
    // bounces back from Whop's checkout redirect (see
    // scripts/add-whatsapp-umrah-checkout-redirects.mjs for that redirect
    // itself). Found missing during the 2026-09-29 handoff audit.
    await createPurchaseClaim(tx, user.id, payment.id);
    if (waPlanMatch.vertical === "travel") return { zeen: { email: user.email, name: user.name, agencyId, isNew, replacedMembershipId } };
    return isNew && user.email ? { newWaAgencyCustomer: { email: user.email, agencyId } } : null;
  }

  const productId = payment.product?.id;
  const courseId = productId ? courseIdForWhopProductId(productId) : null;
  // A bundle is its own Whop product (see src/lib/bundles.ts) - resolved
  // separately from courseId since one payment against it grants MULTIPLE
  // CourseEntitlement rows, not one.
  const bundleCourseIds = !courseId && productId ? courseIdsForWhopBundleProductId(productId) : null;
  const serviceMatch = courseId || bundleCourseIds ? null : serviceKindForWhopPlanId(payment.plan?.id);
  // Proposal plans are created dynamically per-approval (src/lib/
  // proposal-payments.ts), never hardcoded like courses.ts/services.ts -
  // so they can only be resolved with a DB lookup, and only need to be
  // attempted once the static maps above have all already missed.
  const proposalMatch =
    !courseId && !bundleCourseIds && !serviceMatch ? await resolveProposalByWhopPlanId(payment.plan?.id) : null;

  if (!courseId && !bundleCourseIds && !serviceMatch && !proposalMatch) {
    // Doc's "safely rejected/logged rather than granting random access"
    // (Phase 14) - an unrecognized product/plan must never grant anything.
    console.warn(
      `[whop webhook] payment.succeeded for unmapped product "${productId ?? "unknown"}" / plan "${payment.plan?.id ?? "unknown"}" ` +
        `- no entitlement or service request created. Check the WHOP_*_ID env vars against courses.ts / services.ts.`
    );
    return null;
  }

  if (proposalMatch) {
    // A proposal's client already has a real account (created at approval
    // time in recordClientResponse) and never needs a PurchaseClaim - the
    // approval flow, not a payment redirect, is how they got signed in -
    // so this branch skips findOrCreateUser/createPurchaseClaim entirely
    // and just records which leg (setup vs monthly) got paid.
    const leg = classifyProposalPaymentLeg(proposalMatch.leg, payment.billing_reason ?? null);
    const now = new Date();
    if (leg === "setup") {
      // BUNDLED: one checkout charges initial_price (setup) + first
      // renewal_price (month 1) together. Mark both legs paid on this
      // first webhook so admin/client UI don't wait ~30 days for
      // subscription_cycle before showing monthly as active.
      const alsoFirstMonth =
        proposalMatch.proposal.paymentMode === "BUNDLED" && !proposalMatch.proposal.monthlyPaidAt;
      await tx.proposal.update({
        where: { id: proposalMatch.proposal.id },
        data: {
          setupPaidAt: now,
          setupWhopPaymentId: payment.id,
          ...(alsoFirstMonth
            ? { monthlyPaidAt: now, monthlyWhopPaymentId: payment.id }
            : {}),
        },
      });
      await tx.prospect.updateMany({
        where: { proposalId: proposalMatch.proposal.id },
        data: { status: "CUSTOMER", sequenceStoppedAt: now, sequenceStopReason: "paid" },
      });
    } else {
      await tx.proposal.update({
        where: { id: proposalMatch.proposal.id },
        data: { monthlyPaidAt: now, monthlyWhopPaymentId: payment.id },
      });
    }
    return null; // a proposal payment isn't a course sale - outside the ad campaign's Meta tracking scope
  }

  const whopUserId = payment.user?.id ?? null;
  const email = payment.user?.email ?? null;
  const name = payment.user?.name ?? null;

  if (!email && !whopUserId) {
    console.error("[whop webhook] payment.succeeded has no user id or email - cannot resolve an account", payment.id);
    return null;
  }

  const user = await findOrCreateUser(tx, whopUserId, email, name);
  await createPurchaseClaim(tx, user.id, payment.id);

  // Built once, reused by both the single-course and bundle branches below -
  // only course purchases report to Meta (the ad campaign sells courses,
  // not services/proposals), and only when there's an email to hash for
  // user_data.em, Meta's Conversions API requires at least one identifier.
  const metaPurchaseInfo = (contentIds: string[]): MetaPurchaseInfo | null =>
    user.email
      ? {
          email: user.email,
          name: user.name,
          value: whopAmount(payment.subtotal) ?? whopAmount(payment.total) ?? 0,
          currency: payment.currency ?? "usd",
          contentIds,
          eventId: payment.id,
        }
      : null;

  if (courseId) {
    const existingEntitlement = await tx.courseEntitlement.findUnique({
      where: { userId_courseId: { userId: user.id, courseId } },
      select: { id: true },
    });
    await tx.courseEntitlement.upsert({
      where: { userId_courseId: { userId: user.id, courseId } },
      create: {
        userId: user.id,
        courseId,
        status: "active",
        source: "whop",
        whopMembershipId: payment.membership?.id ?? null,
        whopPaymentId: payment.id,
      },
      update: {
        status: "active",
        revokedAt: null,
        whopMembershipId: payment.membership?.id ?? undefined,
        whopPaymentId: payment.id,
      },
    });
    return {
      meta: metaPurchaseInfo([courseId]),
      newCoursePurchase:
        !existingEntitlement && user.email
          ? { email: user.email, courseNames: getCourse(courseId)?.title ?? courseId }
          : undefined,
    };
  }

  if (bundleCourseIds) {
    // One payment, one membership id, but every bundled course gets its own
    // real CourseEntitlement row - the dashboard/access-guard code reads
    // per-course rows and has no notion of a bundle, by design, so a bundle
    // buyer must look identical to someone who bought each course separately.
    let isNewBundlePurchase = false;
    for (const bundledCourseId of bundleCourseIds) {
      const existingEntitlement = await tx.courseEntitlement.findUnique({
        where: { userId_courseId: { userId: user.id, courseId: bundledCourseId } },
        select: { id: true },
      });
      if (!existingEntitlement) isNewBundlePurchase = true;
      await tx.courseEntitlement.upsert({
        where: { userId_courseId: { userId: user.id, courseId: bundledCourseId } },
        create: {
          userId: user.id,
          courseId: bundledCourseId,
          status: "active",
          source: "whop",
          whopMembershipId: payment.membership?.id ?? null,
          whopPaymentId: payment.id,
        },
        update: {
          status: "active",
          revokedAt: null,
          whopMembershipId: payment.membership?.id ?? undefined,
          whopPaymentId: payment.id,
        },
      });
    }
    return {
      meta: metaPurchaseInfo(bundleCourseIds),
      newCoursePurchase:
        isNewBundlePurchase && user.email
          ? { email: user.email, courseNames: bundleCourseIds.map((id) => getCourse(id)?.title ?? id).join(", ") }
          : undefined,
    };
  }

  // serviceMatch is non-null here (the !courseId && !serviceMatch check above returned already otherwise)
  const { serviceId, kind } = serviceMatch!;
  const { isNewProject } = await grantServiceAccess(tx, {
    userId: user.id,
    serviceId,
    kind,
    whopMembershipId: payment.membership?.id ?? null,
    whopSetupPaymentId: kind === "setup" ? payment.id : null,
  });

  if (isNewProject && user.email) {
    return { newServiceCustomer: { email: user.email, serviceName: getService(serviceId)?.title ?? serviceId } };
  }
  return null;
}

/* Shared by handlePaymentSucceeded (the eventual real charge) and
   handleMembershipActivated (trial start - Whop grants access via a
   membership.activated event, whether or not that trial's $0 checkout also
   produces a payment.succeeded). Both call sites are idempotent upserts, so
   whichever event arrives first fully provisions the client and the second
   is a no-op beyond bumping the membership id. */
async function grantServiceAccess(
  tx: Tx,
  params: {
    userId: string;
    serviceId: string;
    kind: "setup" | "monthly";
    whopMembershipId: string | null;
    whopSetupPaymentId?: string | null;
  }
): Promise<{ isNewProject: boolean }> {
  const { userId, serviceId, kind, whopMembershipId, whopSetupPaymentId } = params;

  if (kind === "setup") {
    // Create at "new" if this is the first purchase; if a request already
    // exists (re-purchase, or the monthly plan created it first), leave
    // build `status` alone - a setup re-buy shouldn't reset progress.
    await tx.serviceRequest.upsert({
      where: { userId_serviceId: { userId, serviceId } },
      create: {
        userId,
        serviceId,
        status: "new",
        whopSetupPaymentId: whopSetupPaymentId ?? undefined,
        whopSetupMembershipId: whopMembershipId,
      },
      update: {
        whopSetupPaymentId: whopSetupPaymentId ?? undefined,
        whopSetupMembershipId: whopMembershipId ?? undefined,
      },
    });
  } else {
    // "active" covers a trialing membership too - the client has real
    // access during the trial, they just haven't been charged yet. Whop's
    // own membership.status distinguishes trialing/active/etc if that ever
    // needs surfacing separately; monthlyStatus here only means "has access".
    const existing = await tx.serviceRequest.findUnique({ where: { userId_serviceId: { userId, serviceId } }, select: { paymentFailedAt: true } });
    await tx.serviceRequest.upsert({
      where: { userId_serviceId: { userId, serviceId } },
      create: {
        userId,
        serviceId,
        status: "new",
        monthlyStatus: "active",
        whopMonthlyMembershipId: whopMembershipId,
      },
      update: {
        monthlyStatus: "active",
        whopMonthlyMembershipId: whopMembershipId ?? undefined,
        // A real charge (or a fresh trial activation) for this plan clears
        // any previously-recorded failure - see handlePaymentFailed.
        lastFailedPaymentId: null,
        paymentFailedAt: null,
      },
    });
    // Only auto-resume a project this same failure paused, never a project
    // an admin paused for some unrelated reason - paymentFailedAt being set
    // is exactly that signal (see the ServiceRequest field's own comment).
    if (existing?.paymentFailedAt) {
      await tx.serviceProject.updateMany({
        where: { userId, sourceServiceId: serviceId, stage: "PAUSED" },
        data: { stage: "LIVE" },
      });
    }
    // Re-subscribing brings a cancelled service back (whatever wasn't purged yet is still there).
    await tx.serviceProject.updateMany({
      where: { userId, sourceServiceId: serviceId, stage: "CANCELLED" },
      data: { stage: "LIVE", cancelledAt: null },
    });
  }

  // Every catalog service gets a real ServiceProject delivery workspace on
  // purchase, not just the two vertical offers, this used to be
  // law-firms/brokerages only (Slice 6, 2026-08-28), leaving the 3 core AI
  // Systems services stuck on ServiceRequest alone with no automatic
  // onboarding until an admin manually built them a Proposal. Checking
  // against SERVICES (not a second hardcoded id list) means a future
  // service added there gets this automatically too, no second place to
  // remember to update. Fires on either "setup" or "monthly" kind,
  // whichever purchase happens first, same as before, findFirst-then-
  // create instead of a DB-level upsert since ServiceProject has no
  // @@unique([userId, sourceServiceId]) constraint, keeps a re-buy
  // idempotent in spirit, matching the ServiceRequest upsert pattern above.
  if (SERVICES.some((s) => s.id === serviceId)) {
    const existingProject = await tx.serviceProject.findFirst({
      where: { userId, sourceServiceId: serviceId },
    });
    if (!existingProject) {
      const catalogEntry = getService(serviceId);
      await createServiceProjectWithDefaults(tx, {
        userId,
        title: catalogEntry?.title ?? serviceId,
        sourceServiceId: serviceId,
        whopMonthlyMembershipId: whopMembershipId,
      });
      return { isNewProject: true };
    }
  }
  return { isNewProject: false };
}

/* Zenith HQ addition, 2026-09-25: there was previously no payment.failed
   handler at all - a declined renewal charge left monthlyStatus "active"
   forever and nothing in the product noticed. Only monthly (renewal)
   failures pause anything; a failed setup charge means the client was
   never provisioned in the first place, there's nothing running yet to
   pause. */
async function handlePaymentFailed(tx: Tx, payment: Payment) {
  if (waPlanForWhopPlanId(payment.plan?.id)) {
    const membershipId = payment.membership?.id;
    if (membershipId) await pauseWaAgencyByMembership(tx, membershipId, "PAST_DUE");
    return;
  }

  const serviceMatch = serviceKindForWhopPlanId(payment.plan?.id);
  if (!serviceMatch || serviceMatch.kind !== "monthly") return;

  const whopUserId = payment.user?.id ?? null;
  const email = payment.user?.email ?? null;
  if (!email && !whopUserId) {
    console.error("[whop webhook] payment.failed has no user id or email - cannot resolve an account", payment.id);
    return;
  }
  const user = whopUserId ? await tx.user.findUnique({ where: { whopUserId } }) : email ? await tx.user.findUnique({ where: { email } }) : null;
  if (!user) {
    console.warn(`[whop webhook] payment.failed for an unrecognized user (payment ${payment.id}) - nothing to pause`);
    return;
  }

  await tx.serviceRequest.updateMany({
    where: { userId: user.id, serviceId: serviceMatch.serviceId },
    data: { lastFailedPaymentId: payment.id, paymentFailedAt: new Date() },
  });
  // Pauses every runtime webhook's isProjectPaused() check (Vapi,
  // SignalWire, lead capture) - not just a label. Never touches a project
  // that's already PAUSED/COMPLETED/CANCELLED for its own reason.
  await tx.serviceProject.updateMany({
    where: { userId: user.id, sourceServiceId: serviceMatch.serviceId, stage: { in: ["LIVE", "MAINTENANCE"] } },
    data: { stage: "PAUSED" },
  });
}

/* Trial start: Whop grants access immediately (membership.status
   "trialing") without necessarily billing a $0 payment through
   payment.succeeded first - relying on payment.succeeded alone would leave
   a trial signup with a paid-for-nothing membership and no provisioned
   workspace until day 3. Only "monthly" (renewal) plans ever carry a
   trial, so a setup-plan match here is ignored; course/bundle memberships
   are also ignored (courses provision via CourseEntitlement on payment,
   trials aren't offered on courses). */
async function handleMembershipActivated(tx: Tx, membership: Membership): Promise<PostCommitInfo | null> {
  const waPlanMatch = waPlanForWhopPlanId(membership.plan?.id);
  if (waPlanMatch) {
    const whopUserId = membership.user?.id ?? null;
    const email = membership.user?.email ?? null;
    const name = membership.user?.name ?? null;
    if (!email && !whopUserId) {
      console.error(`[whop webhook] WA membership.activated ${membership.id} has no user id or email`);
      return null;
    }
    if (!email && !(await tx.user.findUnique({ where: { whopUserId: whopUserId! }, select: { id: true } }))) {
      console.error(`[whop webhook] membership.activated ${membership.id}: no email and an unknown Whop user, the payment event will provision it`);
      return null;
    }
    const user = await findOrCreateUser(tx, whopUserId, email, name);
    const { isNew, agencyId, replacedMembershipId } = await provisionWaAgency(tx, {
      userId: user.id,
      userName: user.name,
      userEmail: user.email,
      whopMembershipId: membership.id,
      whopPlanId: membership.plan!.id!,
      plan: waPlanMatch.plan,
      foundingOffer: waPlanMatch.foundingOffer,
      vertical: waPlanMatch.vertical,
      // https://docs.whop.com/api-reference/memberships/membership-activated: a free trial arrives with status "trialing".
      trialing: membership.status === "trialing",
      upgradeAgencyId: upgradeAgencyIdFrom((membership as { metadata?: unknown }).metadata),
    });
    return waPlanMatch.vertical === "travel" ? { zeen: { email: user.email, name: user.name, agencyId, isNew, replacedMembershipId } } : null;
  }

  const serviceMatch = serviceKindForWhopPlanId(membership.plan?.id);
  if (!serviceMatch || serviceMatch.kind !== "monthly") return null;

  const whopUserId = membership.user?.id ?? null;
  const email = membership.user?.email ?? null;
  const name = membership.user?.name ?? null;
  if (!email && !whopUserId) {
    console.error(`[whop webhook] membership.activated ${membership.id} has no user id or email - cannot resolve an account`);
    return null;
  }
  if (!email && !(await tx.user.findUnique({ where: { whopUserId: whopUserId! }, select: { id: true } }))) {
    console.error(`[whop webhook] membership.activated ${membership.id}: no email and an unknown Whop user, the payment event will provision it`);
    return null;
  }

  const user = await findOrCreateUser(tx, whopUserId, email, name);
  await grantServiceAccess(tx, {
    userId: user.id,
    serviceId: serviceMatch.serviceId,
    kind: "monthly",
    whopMembershipId: membership.id,
  });
  return null;
}

async function handleMembershipDeactivated(tx: Tx, membership: Membership) {
  if (waPlanForWhopPlanId(membership.plan?.id)) {
    await pauseWaAgencyByMembership(tx, membership.id, "CANCELLED");
    return;
  }

  const courseResult = await tx.courseEntitlement.updateMany({
    where: { whopMembershipId: membership.id, status: "active" },
    data: { status: "revoked", revokedAt: new Date() },
  });

  const cancelledRequests = await tx.serviceRequest.findMany({
    where: { whopMonthlyMembershipId: membership.id, monthlyStatus: "active" },
    select: { userId: true, serviceId: true },
  });
  const serviceResult = await tx.serviceRequest.updateMany({
    where: { whopMonthlyMembershipId: membership.id, monthlyStatus: "active" },
    data: { monthlyStatus: "canceled" }, // build `status` is untouched - a lapsed retainer doesn't erase what was built
  });
  // A cancelled subscription stops the service itself (every runtime checks isProjectPaused/runnableProject),
  // and starts the clock on deleting the client data it holds (see purgeCancelledDocChaserData).
  for (const r of cancelledRequests) {
    await tx.serviceProject.updateMany({
      where: { userId: r.userId, sourceServiceId: r.serviceId, stage: { notIn: ["CANCELLED", "COMPLETED"] } },
      data: { stage: "CANCELLED", cancelledAt: new Date() },
    });
  }

  if (courseResult.count === 0 && serviceResult.count === 0) {
    console.warn(`[whop webhook] membership.deactivated for ${membership.id} matched no active entitlement or service request`);
  }
}

async function findOrCreateUser(
  tx: Tx,
  whopUserId: string | null,
  email: string | null,
  name: string | null
) {
  if (whopUserId) {
    const byWhopId = await tx.user.findUnique({ where: { whopUserId } });
    if (byWhopId) return byWhopId;
  }
  if (email) {
    const byEmail = await tx.user.findUnique({ where: { email } });
    if (byEmail) {
      // Backfill the stronger identity (Phase 5) the first time we see it.
      if (whopUserId && !byEmail.whopUserId) {
        return tx.user.update({ where: { id: byEmail.id }, data: { whopUserId } });
      }
      return byEmail;
    }
  }
  if (!email) {
    throw new Error("Cannot create a user from a payment with no email and no existing whopUserId match");
  }
  return tx.user.create({ data: { email, whopUserId: whopUserId ?? undefined, name: name ?? undefined } });
}

/* Gives every buyer a real password the moment they pay (first purchase
   only - later repeat purchases reuse the existing one, and a self-chosen
   change on /profile is never overwritten) and drops a claim row keyed by
   this exact payment id. /api/auth/claim reads that row when the buyer's
   browser bounces back from Whop's checkout redirect, so they land on
   /dashboard already signed in with no email round-trip required. */
async function createPurchaseClaim(tx: Tx, userId: string, paymentId: string) {
  const user = await tx.user.findUniqueOrThrow({ where: { id: userId } });

  if (!user.passwordEnc) {
    await tx.user.update({ where: { id: userId }, data: { passwordEnc: encryptPassword(generateStrongPassword()) } });
  }

  await tx.purchaseClaim.upsert({
    where: { paymentId },
    create: { paymentId, userId, expiresAt: new Date(Date.now() + 30 * 60 * 1000) },
    update: {}, // a retried webhook delivery must never regenerate/overwrite an already-issued claim
  });
}
