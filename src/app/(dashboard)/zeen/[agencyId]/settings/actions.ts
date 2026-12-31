"use server";

import { Prisma } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { sendPlainEmail } from "@/lib/outreach-mail";
import { createPasswordResetToken } from "@/lib/password-reset";
import { getWhopClient } from "@/lib/whop";
import { AGENT_NAME } from "@/lib/whatsapp-umrah/agent-name";
import { logWaAuditEvent } from "@/lib/whatsapp-umrah/audit";
import { parseOccasionForm } from "@/lib/whatsapp-umrah/occasions";
import { requireTravelMember, type ActionDone } from "@/lib/zeen/access";
import { zeenWhopPlan } from "@/lib/zeen/whop-ids";
import { checkSettings, cleanAlertPhone, cleanEmail, hoursFrom, type SettingsState } from "@/lib/zeen/settings";
import { canUpgrade, soldCurrency, zeenPlan } from "@/lib/zeen/plans";
import { createZeenUpgradeCheckout } from "@/lib/zeen/checkout";
import { createExtraRepliesCheckout } from "@/lib/whatsapp-umrah/extra-replies";
import { agencyCurrency } from "@/lib/zeen/kb/store";

/* Settings. The agency's settings, its team and its billing are the owner's to change; each person saves their own alert
   number, and anyone on the team can keep the occasions calendar. */

const refresh = (agencyId: string) => revalidatePath(`/zeen/${agencyId}`, "layout");
const siteUrl = () => (process.env.NEXT_PUBLIC_SITE_URL || process.env.SITE_URL || "https://zenith-studio.site").replace(/\/$/, "");
const OWNER_ONLY = { ok: false as const, error: "Only the owner can change this." };

export async function saveSettingsAction(agencyId: string, input: SettingsState): Promise<ActionDone> {
  const { agency, userId, role } = await requireTravelMember(agencyId);
  if (role !== "OWNER") return OWNER_ONLY;
  const members = await db.waMembership.findMany({ where: { agencyId: agency.id }, select: { userId: true } });
  const checked = checkSettings(input, members.map((m) => m.userId));
  if (!checked.ok) return checked;
  const s = checked.value;
  const data = {
    tone: s.tone,
    signOff: s.signOff ? `${AGENT_NAME}, ${s.agencyName}` : null,
    languagesEnabled: s.languages,
    businessHours: (hoursFrom(s.days) ?? Prisma.JsonNull) as Prisma.InputJsonValue,
    timezone: s.timezone,
    awayMode: s.open247 ? ("AI_REPLIES" as const) : ("AWAY_MESSAGE_ONLY" as const),
    awayMessage: s.awayMessage || null,
    handoffRules: s.rules,
    handoffRecipientIds: s.recipients,
    handoffMode: s.roundRobin ? "round_robin" : "everyone",
    retentionMonths: s.retentionMonths,
    monthlyReplyLimit: s.replyLimit ? Number(s.replyLimit) : null,
  };
  await db.waAgentSettings.upsert({ where: { agencyId: agency.id }, create: { agencyId: agency.id, agentName: AGENT_NAME, ...data }, update: data });
  if (s.agencyName !== agency.name) {
    await db.waAgency.update({ where: { id: agency.id }, data: { name: s.agencyName } });
    await logWaAuditEvent(agency.id, userId, "agency_renamed", { from: agency.name, to: s.agencyName });
  }
  await logWaAuditEvent(agency.id, userId, "settings_saved");
  refresh(agencyId);
  return { ok: true };
}

export type InviteResult = { ok: false; error: string } | { ok: true; message: string };

/** Adds a teammate. A new person is emailed a link to set their password; someone who already has one is told to sign in. */
export async function inviteTeammateAction(agencyId: string, name: string, email: string): Promise<InviteResult> {
  const { agency, userId, role } = await requireTravelMember(agencyId);
  if (role !== "OWNER") return OWNER_ONLY;
  const address = cleanEmail(email);
  const person = name.replace(/\s+/g, " ").trim().slice(0, 80);
  if (!person) return { ok: false, error: "Add their name." };
  if (!address) return { ok: false, error: "Enter a full email address." };
  const [members, sub] = await Promise.all([db.waMembership.count({ where: { agencyId: agency.id } }), db.waSubscription.findUnique({ where: { agencyId: agency.id }, select: { plan: true } })]);
  const { seats, name: planName } = zeenPlan(sub?.plan);
  if (members >= seats) return { ok: false, error: seats === 1 ? `The ${planName} plan has 1 seat, which is yours.` : `Your plan has ${seats} seats and they are all in use.` };

  const user = (await db.user.findUnique({ where: { email: address }, select: { id: true, passwordEnc: true } })) ?? (await db.user.create({ data: { email: address, name: person }, select: { id: true, passwordEnc: true } }));
  if (await db.waMembership.findFirst({ where: { agencyId: agency.id, userId: user.id }, select: { id: true } })) return { ok: false, error: "They are already on your team." };
  await db.waMembership.create({ data: { agencyId: agency.id, userId: user.id, role: "AGENT" } });
  await logWaAuditEvent(agency.id, userId, "teammate_added", { teammateId: user.id });
  refresh(agencyId);

  // A password link only ever goes to the invited address, and never for an account that already has a password.
  const link = user.passwordEnc ? null : await createPasswordResetToken(address);
  const how = link
    ? `Set your password here (the link works once, for 1 hour):\n${siteUrl()}/sign-in/reset?token=${link.token}\n\nIf it has expired, choose "Forgot password?" on ${siteUrl()}/sign-in with this email address.`
    : `Sign in with this email address at ${siteUrl()}/sign-in. If you don't know your password, choose "Forgot password?".`;
  try {
    if (!process.env.RESEND_API_KEY) throw new Error("email is not set up");
    await sendPlainEmail(address, `You've been added to ${agency.name}`, `${person},\n\nYou've been added to the ${agency.name} team inbox on Zenith Studio.\n\n${how}`);
  } catch (e) {
    console.error("[zeen] invite email not sent", e);
    return { ok: true, message: `${person} was added, but the email couldn't be sent. Ask them to use "Forgot password?" on the sign-in page.` };
  }
  return { ok: true, message: `${person} was added and emailed at ${address}.` };
}

/** Takes someone off the team. Their open chats and leads are left unassigned. */
export async function removeTeammateAction(agencyId: string, teammateId: string): Promise<ActionDone> {
  const { agency, userId, role } = await requireTravelMember(agencyId);
  if (role !== "OWNER") return OWNER_ONLY;
  const target = await db.waMembership.findFirst({ where: { agencyId: agency.id, userId: teammateId }, select: { id: true, role: true } });
  if (!target) return { ok: false, error: "They are not on your team." };
  if (target.role === "OWNER") return { ok: false, error: "The owner can't be removed." };
  const settings = await db.waAgentSettings.findUnique({ where: { agencyId: agency.id }, select: { handoffRecipientIds: true } });
  await db.$transaction([
    db.waMembership.delete({ where: { id: target.id } }),
    db.waConversation.updateMany({ where: { agencyId: agency.id, assigneeId: teammateId }, data: { assigneeId: null } }),
    db.waLead.updateMany({ where: { agencyId: agency.id, ownerId: teammateId }, data: { ownerId: null } }),
    db.waAgentSettings.updateMany({ where: { agencyId: agency.id }, data: { handoffRecipientIds: (settings?.handoffRecipientIds ?? []).filter((id) => id !== teammateId) } }),
  ]);
  await logWaAuditEvent(agency.id, userId, "teammate_removed", { teammateId });
  refresh(agencyId);
  return { ok: true };
}

/** A person's own WhatsApp hand-off alerts. Only they can switch them on, because it is their number and their consent. */
export async function saveMyAlertsAction(agencyId: string, phone: string, agreed: boolean): Promise<ActionDone> {
  const { agency, userId } = await requireTravelMember(agencyId);
  const number = cleanAlertPhone(phone);
  if (agreed && !number) return { ok: false, error: "Enter your WhatsApp number with its country code, for example +44 7700 900123." };
  const mine = await db.waMembership.findFirst({ where: { agencyId: agency.id, userId }, select: { id: true, alertPhone: true, alertOptInAt: true } });
  if (!mine) return { ok: false, error: "You are not on this team." };
  // The consent date is kept while the same number stays switched on.
  const since = agreed ? (mine.alertPhone === number && mine.alertOptInAt ? mine.alertOptInAt : new Date()) : null;
  await db.waMembership.update({ where: { id: mine.id }, data: { alertPhone: agreed ? number : null, alertOptInAt: since } });
  await logWaAuditEvent(agency.id, userId, agreed ? "team_alerts_on" : "team_alerts_off");
  refresh(agencyId);
  return { ok: true };
}

export async function addOccasionAction(agencyId: string, name: string, startDate: string, endDate: string): Promise<ActionDone> {
  const { agency } = await requireTravelMember(agencyId);
  const form = new FormData();
  form.set("name", name);
  form.set("startDate", startDate);
  form.set("endDate", endDate);
  const parsed = parseOccasionForm(form);
  if (!parsed.ok) return parsed;
  if ((await db.waOccasion.count({ where: { agencyId: agency.id } })) >= 100) return { ok: false, error: "That's the most occasions one calendar can hold. Remove old ones first." };
  await db.waOccasion.create({ data: { ...parsed.value, agencyId: agency.id } });
  refresh(agencyId);
  return { ok: true };
}

export async function removeOccasionAction(agencyId: string, occasionId: string): Promise<ActionDone> {
  const { agency } = await requireTravelMember(agencyId);
  await db.waOccasion.deleteMany({ where: { id: occasionId, agencyId: agency.id } });
  refresh(agencyId);
  return { ok: true };
}

export type CheckoutResult = { ok: true; url: string } | { ok: false; error: string };
const CHECKOUT_FAILED = { ok: false as const, error: "Checkout isn't available just now. Try again, or email hello@zenith-studio.site." };

/** A Whop checkout for 500 more replies. Replies are credited by the webhook once the payment succeeds. */
export async function buyRepliesAction(agencyId: string): Promise<CheckoutResult> {
  const { agency, userId, role } = await requireTravelMember(agencyId);
  if (role !== "OWNER") return OWNER_ONLY;
  const sub = await db.waSubscription.findUnique({ where: { agencyId: agency.id }, select: { status: true, trialEndsAt: true } });
  if (sub?.status !== "ACTIVE" || sub.trialEndsAt) return { ok: false, error: "Extra replies can be bought on a paid, active plan." };
  try {
    const { url } = await createExtraRepliesCheckout(agency.id, siteUrl());
    await logWaAuditEvent(agency.id, userId, "extra_replies_checkout_started");
    return { ok: true, url };
  } catch (e) {
    console.error("[zeen] extra replies checkout failed", e);
    return CHECKOUT_FAILED;
  }
}

/** A Whop checkout for Agency Pro. The plan changes when the webhook confirms the payment, and the old subscription is cancelled then. */
export async function upgradePlanAction(agencyId: string): Promise<CheckoutResult> {
  const { agency, userId, role } = await requireTravelMember(agencyId);
  if (role !== "OWNER") return OWNER_ONLY;
  const sub = await db.waSubscription.findUnique({ where: { agencyId: agency.id }, select: { plan: true, status: true, whopPlanId: true } });
  if (!sub || !canUpgrade(sub.plan) || sub.status !== "ACTIVE") return { ok: false, error: "The upgrade is for an active Solo or Starter plan." };
  if (zeenWhopPlan(sub.whopPlanId)?.yearly) return { ok: false, error: "To move to Agency Pro on yearly billing, email hello@zenith-studio.site." };
  try {
    const url = await createZeenUpgradeCheckout(agency.id, soldCurrency(await agencyCurrency(agency.id)), siteUrl());
    await logWaAuditEvent(agency.id, userId, "upgrade_checkout_started");
    return { ok: true, url };
  } catch (e) {
    console.error("[zeen] upgrade checkout failed", e);
    return CHECKOUT_FAILED;
  }
}

/** Cancels at the end of the paid period. The Whop webhook, not this click, is what later pauses the agency. */
export async function cancelPlanAction(agencyId: string): Promise<ActionDone> {
  const { agency, userId, role } = await requireTravelMember(agencyId);
  if (role !== "OWNER") return OWNER_ONLY;
  const subscription = await db.waSubscription.findUnique({ where: { agencyId: agency.id }, select: { whopMembershipId: true } });
  if (!subscription?.whopMembershipId) return { ok: false, error: "There is no subscription to cancel." };
  try {
    await getWhopClient().memberships.cancel(subscription.whopMembershipId, { cancellation_mode: "at_period_end" });
  } catch (e) {
    console.error("[zeen] cancel failed", e);
    return { ok: false, error: "The cancellation didn't go through. Try again, or email hello@zenith-studio.site." };
  }
  await logWaAuditEvent(agency.id, userId, "subscription_cancel_requested");
  refresh(agencyId);
  return { ok: true };
}
