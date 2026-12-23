import { db } from "@/lib/db";
import { sendPlainEmail } from "@/lib/outreach-mail";
import { routeHandoff, sendTeamWhatsAppAlerts } from "@/lib/zeen/handoff-routing";
import { HANDOFF_CATEGORIES, handoffCategory } from "./agent/handoff-category";
import { containsSensitiveData } from "./agent/pre-guards";

/* When the agent hands a chat to a person, the customer is told "someone will get back to you". Nothing told
   the person. This emails the agency's team when a chat needs them, and again (at most every 15 minutes, and
   only while nobody has replied) if the customer keeps writing. A WhatsApp alert would need an approved
   template and the owner's opt-in, which aren't built, so email is the channel. */

const SITE_URL = "https://zenith-studio.site";
export const REPEAT_ALERT_MINUTES = 15;

/** Whether a customer who is still waiting on a person should trigger another email: never if someone from the
    team has replied since the last alert, otherwise once the quiet period has passed. */
export function shouldAlertAgain(input: { alertedAt: Date | null; lastHumanReplyAt: Date | null; now?: Date }): boolean {
  const { alertedAt, lastHumanReplyAt, now = new Date() } = input;
  if (!alertedAt) return true;
  if (lastHumanReplyAt && lastHumanReplyAt > alertedAt) return false;
  return now.getTime() - alertedAt.getTime() >= REPEAT_ALERT_MINUTES * 60_000;
}

/** The customer's words for the email, or a note instead when they might be a passport or card number or when
    the message wasn't text, so those never travel by email. */
export function describeCustomerMessage(message: string | null): string {
  if (message === null) return "(a photo, document, voice note or other non-text message)";
  if (containsSensitiveData(message)) return "(a message that looks like it contains a passport or card number, so it is not shown here)";
  const text = message.replace(/\s+/g, " ").trim();
  return text.length > 300 ? `${text.slice(0, 297)}...` : text;
}

export function handoffEmail(input: { agencyName: string; agencyId: string; conversationId: string; customer: string; reason: string | null; message: string | null; summary?: string; repeat: boolean; /** Which dashboard the link opens: travel agencies use the Zeen one. */ travel?: boolean }) {
  const link = `${SITE_URL}/${input.travel ? "zeen" : "whatsapp-umrah"}/${input.agencyId}/inbox?c=${input.conversationId}`;
  const subject = input.repeat ? `${input.agencyName}: ${input.customer} is still waiting for a reply` : `${input.agencyName}: ${input.customer} needs a person`;
  const lines = [
    input.repeat ? `${input.customer} has written again and nobody has replied yet. The agent stays quiet in this chat until you take over or resume it.` : `The agent has handed a WhatsApp chat to your team. The customer was told someone will get back to them.`,
    "",
    ...(input.reason && !input.repeat ? [`Type: ${HANDOFF_CATEGORIES[handoffCategory(input.reason)].label}`, `Why: ${input.reason}`] : []),
    `Customer: ${input.customer}`,
    `Their message: ${describeCustomerMessage(input.message)}`,
    ...(input.summary && !input.repeat ? [`What we know so far: ${input.summary}`] : []),
    "",
    `Open the chat and reply: ${link}`,
  ];
  return { subject, text: lines.join("\n") };
}

/** The team's email addresses, or just the listed people's. */
async function teamEmails(agencyId: string, onlyUserIds: string[] | null = null): Promise<{ agencyName: string; emails: string[] } | null> {
  const agency = await db.waAgency.findUnique({
    where: { id: agencyId },
    select: { name: true, memberships: { ...(onlyUserIds ? { where: { userId: { in: onlyUserIds } } } : {}), select: { user: { select: { email: true } } } } },
  });
  if (!agency) return null;
  return { agencyName: agency.name, emails: agency.memberships.map((m) => m.user.email).filter((e): e is string => !!e) };
}

async function sendAlert(args: { agencyId: string; conversationId: string; reason: string | null; message: string | null; summary?: string; repeat: boolean }): Promise<void> {
  // A travel agency may give the chat to one person (round robin) or tell only chosen people.
  const routing = await routeHandoff(args.agencyId, args.conversationId);
  const team = await teamEmails(args.agencyId, routing.recipientIds);
  if (!team) return;
  const conversation = await db.waConversation.findUnique({ where: { id: args.conversationId }, select: { contact: { select: { name: true, phone: true } } } });
  const customer = conversation?.contact.name || (conversation?.contact.phone ? `+${conversation.contact.phone}` : "A customer");
  const { subject, text } = handoffEmail({ agencyName: team.agencyName, agencyId: args.agencyId, conversationId: args.conversationId, customer, reason: args.reason, message: args.message, summary: args.summary, repeat: args.repeat, travel: routing.vertical === "travel" });
  if (routing.vertical === "travel") await sendTeamWhatsAppAlerts(args.agencyId, routing.recipientIds, customer).catch((err) => console.error("[zeen] team alert failed", err));
  await db.waConversation.update({ where: { id: args.conversationId }, data: { humanAlertedAt: new Date() } });
  await Promise.all(team.emails.map((to) => sendPlainEmail(to, subject, text).catch((err) => console.error("[whatsapp-umrah] handoff alert email failed", err))));
}

/** A chat was just handed to a person by the agent. Never throws: an alert that fails must not break the reply path. */
export async function alertHandoff(args: { agencyId: string; conversationId: string; reason: string; message: string | null; summary?: string }): Promise<void> {
  try {
    await sendAlert({ ...args, repeat: false });
  } catch (err) {
    console.error("[whatsapp-umrah] handoff alert failed", err);
  }
}

/** The customer wrote again in a chat that is waiting on a person. Emails again only if nobody has replied and
    the last alert was long enough ago. Never throws. */
export async function alertWaitingCustomer(args: { agencyId: string; conversationId: string; message: string | null }): Promise<void> {
  try {
    const conversation = await db.waConversation.findUnique({ where: { id: args.conversationId }, select: { humanAlertedAt: true } });
    if (!conversation) return;
    const lastReply = await db.waMessage.findFirst({ where: { conversationId: args.conversationId, direction: "OUT", sender: "HUMAN" }, orderBy: { createdAt: "desc" }, select: { createdAt: true } });
    if (!shouldAlertAgain({ alertedAt: conversation.humanAlertedAt, lastHumanReplyAt: lastReply?.createdAt ?? null })) return;
    await sendAlert({ ...args, reason: null, repeat: true });
  } catch (err) {
    console.error("[whatsapp-umrah] waiting-customer alert failed", err);
  }
}

/** A chat is waiting on a person when it has been handed over and nobody on the team has replied since the
    customer last wrote. (The agent's own "someone will get back to you" does not count as a reply.) */
export function isWaitingOnPerson(chat: { status: string; lastCustomerMessageAt: Date | null; lastHumanReplyAt: Date | null }): boolean {
  if (chat.status !== "HUMAN" || !chat.lastCustomerMessageAt) return false;
  return !chat.lastHumanReplyAt || chat.lastHumanReplyAt < chat.lastCustomerMessageAt;
}

/** How many chats are waiting on a person right now. For the dashboard's Overview card and Inbox badge. */
export async function countWaitingConversations(agencyId: string): Promise<number> {
  const chats = await db.waConversation.findMany({
    where: { agencyId, status: "HUMAN" },
    take: 100,
    select: { status: true, lastCustomerMessageAt: true, messages: { where: { direction: "OUT", sender: "HUMAN" }, orderBy: { createdAt: "desc" }, take: 1, select: { createdAt: true } } },
  });
  return chats.filter((c) => isWaitingOnPerson({ status: c.status, lastCustomerMessageAt: c.lastCustomerMessageAt, lastHumanReplyAt: c.messages[0]?.createdAt ?? null })).length;
}
