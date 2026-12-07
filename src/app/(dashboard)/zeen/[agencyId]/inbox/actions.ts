"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { decryptSecret } from "@/lib/secrets";
import { deleteContactData } from "@/lib/whatsapp-umrah/gdpr";
import { resumeAi, takeOverConversation } from "@/lib/whatsapp-umrah/handoff";
import { containsSensitiveData } from "@/lib/whatsapp-umrah/agent/pre-guards";
import { createWhatsAppProvider } from "@/lib/whatsapp-umrah/provider";
import { logWaAuditEvent } from "@/lib/whatsapp-umrah/audit";
import { requireTravelMember, type ActionDone } from "@/lib/zeen/access";
import { replyWindow } from "@/lib/zeen/inbox";
import { cleanPaymentUrl } from "@/lib/zeen/quote";
import { fillTemplate, listApprovedTemplates, type TemplateOption } from "@/lib/zeen/templates";

/* The shared inbox. Nothing here can reach another agency's chat: every lookup is by id AND agency. A free-form message is only
   sent inside WhatsApp's 24-hour window; outside it only an approved template goes. Internal notes are never sent anywhere. */

const TOKEN_ENV = "META_ACCESS_TOKEN_ENCRYPTION_KEY";
const MAX_MESSAGE = 4000;
const refresh = (agencyId: string) => revalidatePath(`/zeen/${agencyId}`, "layout");

async function ownChat(agencyId: string, conversationId: string) {
  return db.waConversation.findFirst({ where: { id: conversationId, agencyId }, select: { id: true, status: true, assigneeId: true, contactId: true, lastCustomerMessageAt: true, contact: { select: { phone: true, optOut: true } } } });
}

type Chat = NonNullable<Awaited<ReturnType<typeof ownChat>>>;
type Wa = { status: string; phoneNumberId: string | null; encryptedAccessToken: string | null; wabaId: string | null } | null;

function sender(wa: Wa) {
  if (wa?.status !== "CONNECTED" || !wa.phoneNumberId || !wa.encryptedAccessToken) return null;
  return { provider: createWhatsAppProvider(decryptSecret(wa.encryptedAccessToken, TOKEN_ENV)), phoneNumberId: wa.phoneNumberId };
}

/** A person has written in this chat: Zeen steps back, and the chat is theirs if nobody else has it. */
async function claim(agencyId: string, chat: Chat, userId: string) {
  if (chat.status === "AI") await takeOverConversation(agencyId, chat.id, userId);
  if (!chat.assigneeId) await db.waConversation.update({ where: { id: chat.id }, data: { assigneeId: userId } });
  await db.waLead.updateMany({ where: { agencyId, conversationId: chat.id, ownerId: null }, data: { ownerId: chat.assigneeId ?? userId } });
}

/** Sends one free-form message from a person, if WhatsApp allows it, and saves it in the chat. */
export async function sendText(agencyId: string, conversationId: string, text: string): Promise<ActionDone> {
  const { agency, userId } = await requireTravelMember(agencyId);
  const body = text.trim();
  if (!body) return { ok: false, error: "Write a message first." };
  if (body.length > MAX_MESSAGE) return { ok: false, error: `That message is too long. WhatsApp allows ${MAX_MESSAGE} characters.` };
  const chat = await ownChat(agency.id, conversationId);
  if (!chat) return { ok: false, error: "That chat no longer exists." };
  if (chat.contact.optOut) return { ok: false, error: "This customer asked to stop receiving messages (STOP), so nothing can be sent." };
  if (!replyWindow(chat.lastCustomerMessageAt).open) return { ok: false, error: "The 24-hour free reply window has closed. Send an approved template instead." };
  const s = sender(agency.whatsapp);
  if (!s) return { ok: false, error: "Your WhatsApp number isn't connected yet." };
  const sent = await s.provider.sendText({ phoneNumberId: s.phoneNumberId, to: chat.contact.phone, body });
  if (!sent.ok) return { ok: false, error: `WhatsApp did not accept the message: ${sent.error}` };
  await db.waMessage.create({ data: { conversationId: chat.id, agencyId: agency.id, direction: "OUT", sender: "HUMAN", type: "TEXT", waMessageId: sent.waMessageId, body, metaBillable: true } });
  await claim(agency.id, chat, userId);
  await db.waConversation.update({ where: { id: chat.id }, data: { updatedAt: new Date() } });
  refresh(agencyId);
  return { ok: true };
}

/** A note for the team. It is stored on the chat and never sent to WhatsApp or shown to the AI. */
export async function addNoteAction(agencyId: string, conversationId: string, text: string): Promise<ActionDone> {
  const { agency, userId, userName } = await requireTravelMember(agencyId);
  const body = text.trim().slice(0, 2000);
  if (!body) return { ok: false, error: "Write the note first." };
  if (containsSensitiveData(body)) return { ok: false, error: "That looks like a passport or card number. Please don't keep those here." };
  const chat = await ownChat(agency.id, conversationId);
  if (!chat) return { ok: false, error: "That chat no longer exists." };
  await db.waInternalNote.create({ data: { agencyId: agency.id, conversationId: chat.id, authorId: userId, authorName: userName, body } });
  refresh(agencyId);
  return { ok: true };
}

/** Gives the chat to a teammate (Zeen steps back), or to nobody in particular. */
export async function assignChatAction(agencyId: string, conversationId: string, userId: string | null): Promise<ActionDone> {
  const { agency, userId: me } = await requireTravelMember(agencyId);
  const chat = await ownChat(agency.id, conversationId);
  if (!chat) return { ok: false, error: "That chat no longer exists." };
  if (userId && !(await db.waMembership.findFirst({ where: { agencyId: agency.id, userId }, select: { id: true } }))) return { ok: false, error: "That person is not on your team." };
  if (userId && chat.status === "AI") await takeOverConversation(agency.id, chat.id, me);
  await db.$transaction([
    db.waConversation.update({ where: { id: chat.id }, data: { assigneeId: userId } }),
    db.waLead.updateMany({ where: { agencyId: agency.id, conversationId: chat.id }, data: { ownerId: userId } }),
    ...(userId ? [db.waMembership.updateMany({ where: { agencyId: agency.id, userId }, data: { lastAssignedAt: new Date() } })] : []),
  ]);
  await logWaAuditEvent(agency.id, me, "chat_assigned", { conversationId: chat.id, to: userId });
  refresh(agencyId);
  return { ok: true };
}

export async function takeOverAction(agencyId: string, conversationId: string): Promise<ActionDone> {
  const { userId } = await requireTravelMember(agencyId);
  return assignChatAction(agencyId, conversationId, userId);
}

/** "Back to Zeen": Zeen answers the next message, and the chat is no longer anyone's. */
export async function backToZeenAction(agencyId: string, conversationId: string): Promise<ActionDone> {
  const { agency } = await requireTravelMember(agencyId);
  const r = await resumeAi(agency.id, conversationId);
  if (!r.ok) return { ok: false, error: "That chat no longer exists." };
  await db.waConversation.updateMany({ where: { id: conversationId, agencyId: agency.id }, data: { assigneeId: null } });
  refresh(agencyId);
  return { ok: true };
}

export async function loadTemplatesAction(agencyId: string): Promise<{ ok: true; templates: TemplateOption[] } | { ok: false; error: string }> {
  const { agency } = await requireTravelMember(agencyId);
  const wa = agency.whatsapp;
  if (wa?.status !== "CONNECTED" || !wa.wabaId || !wa.encryptedAccessToken) return { ok: false, error: "Your WhatsApp number isn't connected yet." };
  return listApprovedTemplates(wa.wabaId, decryptSecret(wa.encryptedAccessToken, TOKEN_ENV));
}

/** Sends an approved template (the only thing allowed outside the window). The template is looked up again so its text can't be made up in the browser. */
export async function sendTemplateAction(agencyId: string, conversationId: string, name: string, language: string, params: string[]): Promise<ActionDone> {
  const { agency, userId } = await requireTravelMember(agencyId);
  const chat = await ownChat(agency.id, conversationId);
  if (!chat) return { ok: false, error: "That chat no longer exists." };
  if (chat.contact.optOut) return { ok: false, error: "This customer asked to stop receiving messages (STOP), so nothing can be sent." };
  const list = await loadTemplatesAction(agencyId);
  if (!list.ok) return list;
  const template = list.templates.find((t) => t.name === name && t.language === language);
  if (!template) return { ok: false, error: "That template is not approved on your WhatsApp account any more." };
  // Offers need the customer's consent (PECR): a marketing template only goes to someone who gave it.
  if (template.category.toUpperCase() === "MARKETING") {
    const consent = await db.waContact.findFirst({ where: { id: chat.contactId, agencyId: agency.id }, select: { marketingOptInAt: true } });
    if (!consent?.marketingOptInAt) return { ok: false, error: "This is a marketing template and this customer hasn't agreed to receive offers. Record their consent first, or use a utility template." };
  }
  const values = params.map((p) => p.trim()).slice(0, template.params);
  if (values.length !== template.params || values.some((v) => !v)) return { ok: false, error: "Fill in every blank in the template." };
  const s = sender(agency.whatsapp);
  if (!s) return { ok: false, error: "Your WhatsApp number isn't connected yet." };
  const sent = await s.provider.sendTemplate({ phoneNumberId: s.phoneNumberId, to: chat.contact.phone, templateName: name, languageCode: language, params: values });
  if (!sent.ok) return { ok: false, error: `WhatsApp did not accept the template: ${sent.error}` };
  await db.waMessage.create({ data: { conversationId: chat.id, agencyId: agency.id, direction: "OUT", sender: "HUMAN", type: "TEMPLATE", templateName: name, waMessageId: sent.waMessageId, body: fillTemplate(template.body, values), metaBillable: true } });
  await claim(agency.id, chat, userId);
  await db.waConversation.update({ where: { id: chat.id }, data: { updatedAt: new Date() } });
  refresh(agencyId);
  return { ok: true };
}

/** The lead for a chat, made if there isn't one yet, so a quote or payment always has somewhere to be recorded. */
async function leadFor(agencyId: string, chat: Chat, ownerId: string) {
  const found = await db.waLead.findFirst({ where: { agencyId, conversationId: chat.id }, orderBy: { createdAt: "desc" }, select: { id: true, stage: true, destination: true } });
  return found ?? db.waLead.create({ data: { agencyId, conversationId: chat.id, contactId: chat.contactId, ownerId: chat.assigneeId ?? ownerId }, select: { id: true, stage: true, destination: true } });
}

/** Sends the quote text, then records it: stage Quote sent, the value, and when it runs out. */
export async function sendQuoteAction(agencyId: string, conversationId: string, q: { text: string; total: number; validDays: number; title: string; destination: string | null }): Promise<ActionDone> {
  const { agency, userId } = await requireTravelMember(agencyId);
  const total = Math.round(Number(q.total));
  const days = Math.min(90, Math.max(1, Math.round(Number(q.validDays)) || 7));
  if (!Number.isFinite(total) || total <= 0) return { ok: false, error: "Set the quote total first." };
  const sent = await sendText(agencyId, conversationId, q.text);
  if (!sent.ok) return sent;
  const chat = await ownChat(agency.id, conversationId);
  if (!chat) return { ok: false, error: "The quote was sent, but the chat could not be updated." };
  const lead = await leadFor(agency.id, chat, userId);
  const now = new Date();
  const stage = lead.stage === "DEPOSIT_PAID" || lead.stage === "BOOKED" ? lead.stage : "QUOTE_SENT";
  await db.$transaction([
    db.waLead.update({ where: { id: lead.id }, data: { stage, value: total, quoteSentAt: now, quoteExpiresAt: new Date(now.getTime() + days * 86_400_000), packagePreference: q.title.slice(0, 160) || undefined, destination: lead.destination ? undefined : q.destination?.slice(0, 120) || undefined } }),
    db.waLeadEvent.create({ data: { leadId: lead.id, type: "quote_sent", detail: String(total) } }),
  ]);
  refresh(agencyId);
  return { ok: true };
}

/** Sends the agency's own payment page link. Zenith never takes or holds the money; this only records that the link went. */
export async function sendPaymentLinkAction(agencyId: string, conversationId: string, p: { url: string; text: string; amount: number | null; saveAsDefault: boolean }): Promise<ActionDone> {
  const { agency, userId, role } = await requireTravelMember(agencyId);
  const url = cleanPaymentUrl(p.url);
  if (!url) return { ok: false, error: "Use a full https:// link to your own payment page." };
  if (!p.text.includes(url) && !p.text.includes(p.url.trim())) return { ok: false, error: "The message no longer contains the payment link." };
  const sent = await sendText(agencyId, conversationId, p.text);
  if (!sent.ok) return sent;
  // Only the owner can change the link the whole team is offered by default.
  if (p.saveAsDefault && role === "OWNER") await db.waAgentSettings.upsert({ where: { agencyId: agency.id }, create: { agencyId: agency.id, agentName: "Zeen", paymentLinkUrl: url }, update: { paymentLinkUrl: url } });
  const chat = await ownChat(agency.id, conversationId);
  if (chat) {
    const lead = await leadFor(agency.id, chat, userId);
    await db.waLeadEvent.create({ data: { leadId: lead.id, type: "payment_link_sent", detail: p.amount ? String(Math.round(p.amount)) : url } });
  }
  await logWaAuditEvent(agency.id, userId, "payment_link_sent", { conversationId, host: new URL(url).host });
  refresh(agencyId);
  return { ok: true };
}

export async function setMarketingConsentAction(agencyId: string, contactId: string, agreed: boolean): Promise<ActionDone> {
  const { agency, userId } = await requireTravelMember(agencyId);
  const r = await db.waContact.updateMany({ where: { id: contactId, agencyId: agency.id }, data: { marketingOptInAt: agreed ? new Date() : null } });
  if (r.count === 0) return { ok: false, error: "That customer no longer exists." };
  await logWaAuditEvent(agency.id, userId, agreed ? "marketing_consent_recorded" : "marketing_consent_removed", { contactId });
  refresh(agencyId);
  return { ok: true };
}

/** UK GDPR erasure: the customer, with every chat, message, lead and note about them. Owner only. */
export async function deleteCustomerAction(agencyId: string, contactId: string): Promise<ActionDone> {
  const { agency, role } = await requireTravelMember(agencyId);
  if (role !== "OWNER") return { ok: false, error: "Only the owner can delete a customer's data." };
  const deleted = await deleteContactData(agency.id, contactId);
  if (!deleted) return { ok: false, error: "That customer no longer exists." };
  refresh(agencyId);
  return { ok: true };
}
