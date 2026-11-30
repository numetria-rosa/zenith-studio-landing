"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { getWhopClient } from "@/lib/whop";
import { getOwnedAgency } from "@/lib/whatsapp-umrah/dashboard-data";
import { ingestDocument } from "@/lib/whatsapp-umrah/kb/ingest";
import { faqToText, packageToText, parseFaqForm, parsePackageForm } from "@/lib/whatsapp-umrah/kb/structured";
import { takeOverConversation, resumeAi } from "@/lib/whatsapp-umrah/handoff";
import { setReplyFlag } from "@/lib/whatsapp-umrah/flags";
import { simulatorBlocked } from "@/lib/whatsapp-umrah/entitlements";
import { parseOccasionForm, SUGGESTED_OCCASIONS } from "@/lib/whatsapp-umrah/occasions";
import { runAgentPipeline } from "@/lib/whatsapp-umrah/agent/pipeline";
import { decryptSecret } from "@/lib/secrets";
import { META_TOKEN_ENV } from "@/lib/whatsapp-umrah/inbound";
import { createWhatsAppProvider } from "@/lib/whatsapp-umrah/provider";
import { deleteContactData } from "@/lib/whatsapp-umrah/gdpr";
import type { BusinessHours } from "@/lib/whatsapp-umrah/hours";
import { isKnownTimezone } from "@/lib/whatsapp-umrah/timezone";
import { Prisma } from "@prisma/client";
import { logWaAuditEvent } from "@/lib/whatsapp-umrah/audit";
import { allAccepted, TERMS_VERSION } from "@/lib/whatsapp-umrah/terms";
import { createExtraRepliesCheckout } from "@/lib/whatsapp-umrah/extra-replies";
import { EMBEDDED_SIGNUP_ENABLED, isEmbeddedSignupCapReached } from "@/lib/whatsapp-umrah/embedded-signup";
import { finishEmbeddedSignup, newRegistrationPin } from "@/lib/whatsapp-umrah/embedded-signup-flow";
import { assertNumberFree, saveWhatsAppConnection } from "@/lib/whatsapp-umrah/connect";
import { getT } from "@/lib/whatsapp-umrah/ui-lang-server";

const HOURS_DAY_KEYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"] as const;

/** Reads the settings form's per-day checkbox+time-pair fields into the
    BusinessHours JSON shape hours.ts reads back (see its own header
    comment). No day checked at all -> null, so an agency that never
    touches this stays exactly "always open", same as before this
    feature existed. */
function parseBusinessHoursForm(formData: FormData): BusinessHours | null {
  const hours: BusinessHours = {};
  let anyOpen = false;
  for (const day of HOURS_DAY_KEYS) {
    if (formData.get(`hours_${day}_open`) === "on") {
      const open = String(formData.get(`hours_${day}_start`) || "09:00");
      const close = String(formData.get(`hours_${day}_end`) || "17:00");
      hours[day] = { open, close };
      anyOpen = true;
    }
  }
  return anyOpen ? hours : null;
}

const SERVICE_WINDOW_MS = 24 * 60 * 60 * 1000;

/* Server actions for the WhatsApp Umrah dashboard - same "re-scope
   ownership independently in every action, never trust the page already
   checked it" rule as service-workspace.ts, since a signed-in client
   could otherwise post a form with a different agencyId in the URL. */

async function requireOwnedAgency(agencyId: string) {
  const session = await auth();
  if (!session?.user?.id) redirect("/sign-in");
  const agency = await getOwnedAgency(agencyId, session.user.id);
  if (!agency) throw new Error("not_found");
  return { userId: session.user.id, agency };
}

/** Starts a purchase of one pack of extra AI replies and returns the Whop checkout to send the owner to. The replies
    are credited by the webhook once the payment succeeds, never here. */
export async function buyExtraRepliesAction(agencyId: string): Promise<{ url: string }> {
  const { userId, agency } = await requireOwnedAgency(agencyId);
  const owner = await db.waMembership.findFirst({ where: { agencyId: agency.id, userId, role: "OWNER" }, select: { id: true } });
  if (!owner) throw new Error("Only the owner can buy extra replies.");
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || process.env.SITE_URL || "https://zenith-studio.site";
  const { url } = await createExtraRepliesCheckout(agency.id, siteUrl);
  await logWaAuditEvent(agency.id, userId, "extra_replies_checkout_started");
  return { url };
}

/** The owner's on/off switch for the AI replies. Pausing leaves the agency LIVE (billing and setup still control
    that) and only sets agentPausedAt: inbound.ts then saves customer messages and alerts the team but sends nothing. */
export async function setAgentPausedAction(agencyId: string, paused: boolean): Promise<void> {
  const { userId, agency } = await requireOwnedAgency(agencyId);
  const owner = await db.waMembership.findFirst({ where: { agencyId: agency.id, userId, role: "OWNER" }, select: { id: true } });
  if (!owner) throw new Error("Only the owner can pause or resume the agent.");
  await db.waAgency.update({ where: { id: agency.id }, data: { agentPausedAt: paused ? new Date() : null } });
  await logWaAuditEvent(agency.id, userId, paused ? "agent_paused" : "agent_resumed");
  revalidatePath(`/whatsapp-umrah/${agencyId}`, "layout");
  revalidatePath(`/zeen/${agencyId}`, "layout");
}

/** The owner ticks every statement in TERMS_ITEMS; the time, who and which version are stored and audit logged. */
export async function acceptTermsAction(agencyId: string, formData: FormData): Promise<void> {
  const { userId, agency } = await requireOwnedAgency(agencyId);
  if (!allAccepted(formData.getAll("accept").map(String))) throw new Error("Tick every box to continue.");
  await db.waAgency.update({ where: { id: agency.id }, data: { termsAcceptedAt: new Date(), termsAcceptedById: userId, termsVersion: TERMS_VERSION } });
  await logWaAuditEvent(agency.id, userId, "terms_accepted", { version: TERMS_VERSION });
  revalidatePath(`/whatsapp-umrah/${agencyId}`, "layout");
}

export async function addKbDocumentAction(agencyId: string, formData: FormData): Promise<void> {
  const { agency } = await requireOwnedAgency(agencyId);
  const title = String(formData.get("title") || "").trim();
  const rawText = String(formData.get("rawText") || "").trim();
  if (!title || !rawText) throw new Error("Title and content are required.");

  const doc = await db.waKbDocument.create({ data: { agencyId: agency.id, kind: "TEXT", title, rawText } });
  const result = await ingestDocument(doc.id);
  if (!result.ok) throw new Error(result.error);
  revalidatePath(`/whatsapp-umrah/${agencyId}`);
}

/** Create (documentId empty) or update a structured package. The form values are kept as JSON so the owner can edit
    them again; the text the AI reads is generated from them and re-embedded on every save. */
export async function savePackageAction(agencyId: string, documentId: string | null, formData: FormData): Promise<void> {
  const { agency } = await requireOwnedAgency(agencyId);
  const parsed = parsePackageForm(formData);
  if (!parsed.ok) throw new Error(parsed.error);
  const data = { title: parsed.fields.name, rawText: packageToText(parsed.fields), fields: parsed.fields as unknown as Prisma.InputJsonValue };
  let id = documentId;
  if (id) {
    const result = await db.waKbDocument.updateMany({ where: { id, agencyId: agency.id, kind: "PACKAGE" }, data });
    if (result.count === 0) throw new Error("not_found");
  } else {
    id = (await db.waKbDocument.create({ data: { ...data, agencyId: agency.id, kind: "PACKAGE" }, select: { id: true } })).id;
  }
  const ingest = await ingestDocument(id);
  if (!ingest.ok) throw new Error(ingest.error);
  revalidatePath(`/whatsapp-umrah/${agencyId}`);
  redirect(`/whatsapp-umrah/${agencyId}/kb?tab=packages`);
}

export async function saveFaqAction(agencyId: string, documentId: string | null, formData: FormData): Promise<void> {
  const { agency } = await requireOwnedAgency(agencyId);
  const parsed = parseFaqForm(formData);
  if (!parsed.ok) throw new Error(parsed.error);
  const data = { title: parsed.fields.question, rawText: faqToText(parsed.fields), fields: parsed.fields as unknown as Prisma.InputJsonValue };
  let id = documentId;
  if (id) {
    const result = await db.waKbDocument.updateMany({ where: { id, agencyId: agency.id, kind: "FAQ" }, data });
    if (result.count === 0) throw new Error("not_found");
  } else {
    id = (await db.waKbDocument.create({ data: { ...data, agencyId: agency.id, kind: "FAQ" }, select: { id: true } })).id;
  }
  const ingest = await ingestDocument(id);
  if (!ingest.ok) throw new Error(ingest.error);
  revalidatePath(`/whatsapp-umrah/${agencyId}`);
  redirect(`/whatsapp-umrah/${agencyId}/kb?tab=faqs`);
}

export async function deleteKbDocumentAction(agencyId: string, documentId: string): Promise<void> {
  const { agency } = await requireOwnedAgency(agencyId);
  await db.waKbDocument.deleteMany({ where: { id: documentId, agencyId: agency.id } }); // cascades chunks
  revalidatePath(`/whatsapp-umrah/${agencyId}`);
}

/** Add or edit one occasion on the agency's calendar (a name plus one day or a date range). Scoped by agency. */
export async function saveOccasionAction(agencyId: string, occasionId: string | null, formData: FormData): Promise<void> {
  const { agency } = await requireOwnedAgency(agencyId);
  const parsed = parseOccasionForm(formData);
  if (!parsed.ok) throw new Error(parsed.error);
  if (occasionId) {
    const result = await db.waOccasion.updateMany({ where: { id: occasionId, agencyId: agency.id }, data: parsed.value });
    if (result.count === 0) throw new Error("not_found");
  } else {
    await db.waOccasion.create({ data: { ...parsed.value, agencyId: agency.id } });
  }
  revalidatePath(`/whatsapp-umrah/${agencyId}/occasions`);
}

export async function deleteOccasionAction(agencyId: string, occasionId: string): Promise<void> {
  const { agency } = await requireOwnedAgency(agencyId);
  await db.waOccasion.deleteMany({ where: { id: occasionId, agencyId: agency.id } });
  revalidatePath(`/whatsapp-umrah/${agencyId}/occasions`);
}

/** Adds the suggested 2027 occasions the agency doesn't already have by name. */
export async function addSuggestedOccasionsAction(agencyId: string): Promise<void> {
  const { agency } = await requireOwnedAgency(agencyId);
  const have = new Set((await db.waOccasion.findMany({ where: { agencyId: agency.id }, select: { name: true } })).map((o) => o.name.toLowerCase()));
  const missing = SUGGESTED_OCCASIONS.filter((o) => !have.has(o.name.toLowerCase()));
  if (missing.length > 0) await db.waOccasion.createMany({ data: missing.map((o) => ({ ...o, agencyId: agency.id })) });
  revalidatePath(`/whatsapp-umrah/${agencyId}/occasions`);
}

export async function takeOverConversationAction(agencyId: string, conversationId: string): Promise<void> {
  const { agency, userId } = await requireOwnedAgency(agencyId);
  const result = await takeOverConversation(agency.id, conversationId, userId);
  if (!result.ok) throw new Error(result.error);
  revalidatePath(`/whatsapp-umrah/${agencyId}/inbox`);
}

export async function flagReplyAction(agencyId: string, messageId: string, flagged: boolean): Promise<void> {
  const { agency } = await requireOwnedAgency(agencyId);
  await setReplyFlag(agency.id, messageId, flagged);
  revalidatePath(`/whatsapp-umrah/${agencyId}/inbox`);
}

export async function resumeAiAction(agencyId: string, conversationId: string): Promise<void> {
  const { agency } = await requireOwnedAgency(agencyId);
  const result = await resumeAi(agency.id, conversationId);
  if (!result.ok) throw new Error(result.error);
  revalidatePath(`/whatsapp-umrah/${agencyId}/inbox`);
}

/** Sends the owner's typed reply for real, same MetaCloudWhatsAppProvider
    path as inbound.ts's AI replies, and the same 24h customer-service-
    window rule from CLAUDE.md §2 - a template is required outside that
    window, and since templates aren't built yet, this fails loudly with a
    clear error instead of silently storing a message the customer never
    receives. */
export async function sendHumanReplyAction(agencyId: string, conversationId: string, formData: FormData): Promise<void> {
  const { agency } = await requireOwnedAgency(agencyId);
  const body = String(formData.get("body") || "").trim();
  if (!body) return;

  const conversation = await db.waConversation.findFirst({
    where: { id: conversationId, agencyId: agency.id },
    select: { id: true, lastCustomerMessageAt: true, contact: { select: { phone: true } } },
  });
  if (!conversation) throw new Error("not_found");

  if (!conversation.lastCustomerMessageAt || Date.now() - conversation.lastCustomerMessageAt.getTime() > SERVICE_WINDOW_MS) {
    throw new Error(
      "It's been more than 24 hours since this customer last messaged. WhatsApp requires a template message outside that window, and templates aren't set up yet - ask the customer to message you again first."
    );
  }
  if (!agency.whatsapp?.phoneNumberId || agency.whatsapp.status !== "CONNECTED" || !agency.whatsapp.encryptedAccessToken) {
    throw new Error("Your WhatsApp number isn't connected yet.");
  }

  const accessToken = decryptSecret(agency.whatsapp.encryptedAccessToken, META_TOKEN_ENV);
  const provider = createWhatsAppProvider(accessToken);
  const sendResult = await provider.sendText({ phoneNumberId: agency.whatsapp.phoneNumberId, to: conversation.contact.phone, body });
  if (!sendResult.ok) throw new Error(sendResult.error || "Sending failed.");

  await db.waMessage.create({
    data: {
      conversationId: conversation.id,
      agencyId: agency.id,
      direction: "OUT",
      sender: "HUMAN",
      type: "TEXT",
      waMessageId: sendResult.waMessageId,
      body,
      metaBillable: true, // billable service-message send from 1 Oct 2026, see CLAUDE.md
    },
  });
  revalidatePath(`/whatsapp-umrah/${agencyId}/inbox`);
}

/** UK GDPR right to erasure (CLAUDE.md §7). Cascades to every conversation,
    message, handoff, lead and lead event for this contact - see
    deleteContactData's own comment. */
export async function deleteContactAction(agencyId: string, contactId: string): Promise<void> {
  const { agency } = await requireOwnedAgency(agencyId);
  const deleted = await deleteContactData(agency.id, contactId);
  if (!deleted) throw new Error("not_found");
  revalidatePath(`/whatsapp-umrah/${agencyId}/inbox`);
  redirect(`/whatsapp-umrah/${agencyId}/inbox`);
}

const LEAD_STATUS_VALUES = ["NEW", "QUALIFIED", "HOT", "HANDED_OFF", "WON", "LOST"] as const;

/** Changes a lead's status the moment the owner picks it in the Leads table (no Save button). */
export async function setLeadStatusAction(agencyId: string, leadId: string, status: string): Promise<void> {
  const { agency } = await requireOwnedAgency(agencyId);
  if (!(LEAD_STATUS_VALUES as readonly string[]).includes(status)) throw new Error("Unknown status.");
  const lead = await db.waLead.findFirst({ where: { id: leadId, agencyId: agency.id }, select: { id: true } });
  if (!lead) throw new Error("not_found");
  await db.$transaction([
    db.waLead.update({ where: { id: lead.id }, data: { status: status as (typeof LEAD_STATUS_VALUES)[number] } }),
    db.waLeadEvent.create({ data: { leadId: lead.id, type: "status_changed", detail: `manually set to ${status}` } }),
  ]);
  revalidatePath(`/whatsapp-umrah/${agencyId}/leads`);
}

export async function updateAgentSettingsAction(agencyId: string, formData: FormData): Promise<void> {
  const { agency } = await requireOwnedAgency(agencyId);
  const languages = formData.getAll("languages").map(String);
  const data = {
    tone: (formData.get("tone") === "FORMAL" ? "FORMAL" : "WARM") as "FORMAL" | "WARM",
    emojiEnabled: formData.get("emojiEnabled") === "on",
    signOff: String(formData.get("signOff") || "").trim() || null,
    languagesEnabled: languages.length > 0 ? languages : ["en"],
    awayMode: (formData.get("awayMode") === "AWAY_MESSAGE_ONLY" ? "AWAY_MESSAGE_ONLY" : "AI_REPLIES") as "AI_REPLIES" | "AWAY_MESSAGE_ONLY",
    awayMessage: String(formData.get("awayMessage") || "").trim() || null,
    businessHours: (parseBusinessHoursForm(formData) ?? Prisma.JsonNull) as Prisma.InputJsonValue,
    timezone: isKnownTimezone(String(formData.get("timezone"))) ? String(formData.get("timezone")) : null,
    autoResumeIdleMinutes: (() => {
      const raw = Number(formData.get("autoResumeIdleMinutes"));
      return Number.isFinite(raw) && raw > 0 ? Math.round(raw) : null;
    })(),
    // UK GDPR (CLAUDE.md §7): per-agency retention setting, default 12
    // months. Read by the monthly purge job, src/lib/whatsapp-umrah/gdpr.ts.
    monthlyReplyLimit: (() => {
      const raw = Math.floor(Number(formData.get("monthlyReplyLimit")));
      return Number.isFinite(raw) && raw > 0 ? raw : null; // blank = the plan's full allowance (see effectiveCap)
    })(),
    retentionMonths: (() => {
      const raw = Number(formData.get("retentionMonths"));
      return Number.isFinite(raw) && raw > 0 ? Math.round(raw) : 12;
    })(),
  };
  await db.waAgentSettings.upsert({ where: { agencyId: agency.id }, create: { agencyId: agency.id, ...data }, update: data });
  const agencyName = String(formData.get("agencyName") || "").trim().slice(0, 80);
  if (agencyName && agencyName !== agency.name) await db.waAgency.update({ where: { id: agency.id }, data: { name: agencyName } });
  revalidatePath(`/whatsapp-umrah/${agencyId}`, "layout");
}

/** Same "cancel at period end, let the membership.deactivated webhook
    actually pause things" shape as service-workspace.ts's
    cancelOwnedMembership - the webhook (see pauseWaAgencyByMembership in
    src/lib/whatsapp-umrah/whop-plans.ts) is the single place that flips
    agency.status, so a client closing the tab mid-request never leaves
    the agency paused without Whop agreeing the subscription actually ended. */
export async function cancelSubscriptionAction(agencyId: string): Promise<void> {
  const { agency } = await requireOwnedAgency(agencyId);
  const subscription = await db.waSubscription.findUnique({ where: { agencyId: agency.id }, select: { whopMembershipId: true } });
  if (!subscription?.whopMembershipId) throw new Error("No active subscription found to cancel.");
  await getWhopClient().memberships.cancel(subscription.whopMembershipId, { cancellation_mode: "at_period_end" });
  revalidatePath(`/whatsapp-umrah/${agencyId}/settings`);
}

/** Fallback path when Embedded Signup is off or its weekly cap is hit (see
    src/lib/whatsapp-umrah/embedded-signup.ts) - no email, this row IS the
    notification: the admin sees it in Zenith HQ's WhatsApp Umrah page and
    connects the number manually from there, same as every agency today. */
export async function requestManualConnectAction(agencyId: string, formData: FormData): Promise<void> {
  const { agency } = await requireOwnedAgency(agencyId);
  const businessName = String(formData.get("businessName") || "").trim();
  const contactEmail = String(formData.get("contactEmail") || "").trim();
  const contactPhone = String(formData.get("contactPhone") || "").trim();
  if (!businessName || !contactEmail || !contactPhone) throw new Error("Business name, email and phone are required.");

  await db.waManualConnectRequest.create({
    data: {
      agencyId: agency.id,
      businessName,
      contactEmail,
      contactPhone,
      wabaId: String(formData.get("wabaId") || "").trim() || null,
      phoneNumberId: String(formData.get("phoneNumberId") || "").trim() || null,
      notes: String(formData.get("notes") || "").trim() || null,
    },
  });
  await logWaAuditEvent(agency.id, null, "manual_connect_requested", { businessName, contactEmail });
  revalidatePath(`/whatsapp-umrah/${agencyId}`);
  revalidatePath(`/zeen/${agencyId}`, "layout");
}

export type SimulatorTurn = { role: "customer" | "ai"; text: string; language?: string; guardsTriggered?: string[]; sources?: { kind: string; title: string }[] };

/** Simulator: calls the real pipeline against the real KB, with a real
    LLM call - the only thing "simulated" is that nothing ever touches
    WhatsApp. Per spec 3.4: simulator messages never count toward the
    reply cap or get metered/logged to WaPromptRun - a genuinely free,
    unlimited test surface. */
export async function simulateMessageAction(agencyId: string, customerMessage: string): Promise<{ text: string; language: string; guardsTriggered: string[]; action: "reply" | "handoff"; sources: { kind: string; title: string }[] }> {
  const { agency } = await requireOwnedAgency(agencyId);
  const blocked = await simulatorBlocked(agency.id);
  if (blocked) return { text: blocked, language: "en", guardsTriggered: ["simulator_limit"], action: "reply", sources: [] };
  const result = await runAgentPipeline({ agencyId: agency.id, customerMessage });
  // Saved like a real chat's runs (no conversation), so test spend counts toward the monthly AI budget.
  if (result.promptRuns.length > 0) {
    await db.waPromptRun.createMany({
      data: result.promptRuns.map((r) => ({ agencyId: agency.id, stage: r.stage, model: r.model, promptVersion: r.promptVersion, inputTokens: r.inputTokens, outputTokens: r.outputTokens, latencyMs: r.latencyMs, costEstimateCents: r.costEstimateCents, guardsTriggered: r.guardsTriggered })),
    });
  }
  return {
    text: result.action === "reply" ? result.text : result.holdingMessage,
    language: result.language,
    guardsTriggered: result.guardsTriggered,
    action: result.action === "reply" && result.readyToBook ? "handoff" : result.action, // a committed booking goes to the team too
    sources: result.action === "reply" ? result.sources : [],
  };
}

/** Embedded Signup finished in the agency owner's browser: exchange the code and connect the number,
    all server-side (src/lib/whatsapp-umrah/embedded-signup-flow.ts). Returns a message instead of
    throwing so the button can show it; the code is only valid for 30 seconds, so this runs at once. */
export async function completeEmbeddedSignupAction(
  agencyId: string,
  input: { code: string; wabaId: string; phoneNumberId: string | null; event: string },
): Promise<{ ok: true; displayPhoneNumber: string | null } | { ok: false; error: string }> {
  const t = await getT();
  const { agency, userId } = await requireOwnedAgency(agencyId);
  if (!EMBEDDED_SIGNUP_ENABLED || (await isEmbeddedSignupCapReached())) return { ok: false, error: t("Connecting with Meta is not available right now. Please use the request form instead.") };
  const appId = process.env.NEXT_PUBLIC_META_APP_ID;
  const appSecret = process.env.META_APP_SECRET;
  if (!appId || !appSecret) return { ok: false, error: t("Connecting with Meta is not configured yet. Please use the request form instead.") };

  const pin = newRegistrationPin();
  try {
    // Checked first so a number another dashboard holds is never touched at Meta (registering sets a new PIN).
    if (input.phoneNumberId) await assertNumberFree(agency.id, String(input.phoneNumberId));
    const result = await finishEmbeddedSignup(
      { code: String(input.code), wabaId: String(input.wabaId), phoneNumberId: input.phoneNumberId ? String(input.phoneNumberId) : null, event: String(input.event) },
      { fetch, appId, appSecret, pin },
    );
    await saveWhatsAppConnection({
      agencyId: agency.id,
      wabaId: String(input.wabaId),
      phoneNumberId: result.phoneNumberId,
      displayPhoneNumber: result.displayPhoneNumber,
      accessToken: result.accessToken,
      method: "EMBEDDED_SIGNUP",
      actorUserId: userId,
      registrationPin: result.registered ? pin : null,
    });
    if (result.syncErrors.length > 0) await logWaAuditEvent(agency.id, userId, "coexistence_sync_failed", { errors: result.syncErrors });
    revalidatePath(`/whatsapp-umrah/${agencyId}`);
    revalidatePath(`/zeen/${agencyId}`, "layout");
    return { ok: true, displayPhoneNumber: result.displayPhoneNumber };
  } catch (err) {
    const error = err instanceof Error ? err.message : t("Connecting with Meta failed.");
    await logWaAuditEvent(agency.id, userId, "embedded_signup_failed", { error, wabaId: input.wabaId, event: input.event });
    return { ok: false, error };
  }
}
