import { db } from "@/lib/db";
import { decryptSecret } from "@/lib/secrets";
import { logWaAuditEvent } from "@/lib/whatsapp-umrah/audit";
import { createWhatsAppProvider } from "@/lib/whatsapp-umrah/provider";
import { asVertical, type Vertical } from "@/lib/whatsapp-umrah/vertical";
import { asHandoffMode, nextInTurn, recipientsOf } from "./assign";

/* What happens, for a travel agency, when a chat needs a person: who is told, who it is assigned to, and the WhatsApp alert to
   teammates who asked for one. Umrah agencies are left as they were (everyone is emailed). */

export type Routing = { vertical: Vertical; recipientIds: string[] | null; assigneeId: string | null };

/** Decides who hears about this chat. In round-robin mode the chat is given to the next person in turn (once; asking again
    returns the same person). `recipientIds: null` means the whole team. */
export async function routeHandoff(agencyId: string, conversationId: string): Promise<Routing> {
  const agency = await db.waAgency.findUnique({ where: { id: agencyId }, select: { vertical: true, agentSettings: { select: { handoffMode: true, handoffRecipientIds: true } }, memberships: { select: { userId: true, lastAssignedAt: true } } } });
  const vertical = asVertical(agency?.vertical);
  if (!agency || vertical !== "travel") return { vertical, recipientIds: null, assigneeId: null };
  const recipients = recipientsOf(agency.memberships, agency.agentSettings?.handoffRecipientIds ?? []);
  const conversation = await db.waConversation.findFirst({ where: { id: conversationId, agencyId }, select: { assigneeId: true } });
  const current = agency.memberships.some((m) => m.userId === conversation?.assigneeId) ? (conversation?.assigneeId ?? null) : null;
  if (current) return { vertical, recipientIds: [current], assigneeId: current };
  if (asHandoffMode(agency.agentSettings?.handoffMode) !== "round_robin") return { vertical, recipientIds: recipients.map((r) => r.userId), assigneeId: null };
  const next = nextInTurn(recipients);
  if (!next) return { vertical, recipientIds: null, assigneeId: null };
  await db.$transaction([
    db.waConversation.update({ where: { id: conversationId }, data: { assigneeId: next.userId } }),
    db.waMembership.updateMany({ where: { agencyId, userId: next.userId }, data: { lastAssignedAt: new Date() } }),
    db.waLead.updateMany({ where: { agencyId, conversationId, ownerId: null }, data: { ownerId: next.userId } }),
  ]);
  return { vertical, recipientIds: [next.userId], assigneeId: next.userId };
}

/** The WhatsApp template each agency must have approved on its own WhatsApp account before teammate alerts can be sent:
    name "zeen_team_alert", language "en", category Utility, body with two variables: {{1}} the customer, {{2}} the agency. */
export const TEAM_ALERT_TEMPLATE = { name: "zeen_team_alert", language: "en" } as const;

/** Sends the alert to each listed teammate who saved a WhatsApp number and agreed to receive alerts. Meta bills the agency for
    each one. Failures (most often: the template is not approved yet) are logged and never break the hand-off; email still goes. */
export async function sendTeamWhatsAppAlerts(agencyId: string, userIds: string[] | null, customer: string): Promise<number> {
  const agency = await db.waAgency.findUnique({
    where: { id: agencyId },
    select: { name: true, whatsapp: { select: { status: true, phoneNumberId: true, encryptedAccessToken: true } }, memberships: { where: { alertOptInAt: { not: null }, alertPhone: { not: null }, ...(userIds ? { userId: { in: userIds } } : {}) }, select: { alertPhone: true } } },
  });
  const wa = agency?.whatsapp;
  if (!agency || agency.memberships.length === 0 || wa?.status !== "CONNECTED" || !wa.phoneNumberId || !wa.encryptedAccessToken) return 0;
  const provider = createWhatsAppProvider(decryptSecret(wa.encryptedAccessToken, "META_ACCESS_TOKEN_ENCRYPTION_KEY"));
  let sent = 0;
  for (const m of agency.memberships) {
    const r = await provider.sendTemplate({ phoneNumberId: wa.phoneNumberId, to: m.alertPhone!, templateName: TEAM_ALERT_TEMPLATE.name, languageCode: TEAM_ALERT_TEMPLATE.language, params: [customer, agency.name] });
    if (r.ok) sent++;
    else console.error("[zeen] team alert not sent", r.error);
  }
  if (sent > 0) await logWaAuditEvent(agencyId, null, "team_whatsapp_alert_sent", { count: sent });
  return sent;
}
