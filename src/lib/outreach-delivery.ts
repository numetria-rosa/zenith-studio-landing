import { Resend } from "resend";
import { db } from "@/lib/db";

/* What happened to each outreach email, read from Resend's list of sent emails (GET /emails, last_event on every row:
   https://resend.com/docs/api-reference/emails/list-emails), so no webhook has to be set up. Matched by address, so a follow-up counts too. */

type Sent = { to: string[]; last_event: string };
// The worst news wins: one complaint or bounce matters more than an earlier delivery.
const RANK: Record<string, [number, string]> = {
  complained: [3, "complained"],
  bounced: [2, "bounced"],
  suppressed: [2, "bounced"],
  delivered: [1, "delivered"],
  opened: [1, "delivered"],
  clicked: [1, "delivered"],
};
const STATUS_RANK: Record<string, number> = { complained: 3, bounced: 2, delivered: 1 };

/** The contacts whose status has to change. Never steps back from a bounce or complaint already on record. */
export function deliveryChanges(contacts: { id: string; email: string; status: string }[], sent: Sent[]): { id: string; status: string }[] {
  const best = new Map<string, [number, string]>();
  for (const s of sent) {
    const r = RANK[s.last_event];
    if (!r) continue;
    for (const to of s.to) {
      const email = (to.match(/<([^>]+)>/)?.[1] ?? to).trim().toLowerCase();
      if (r[0] > (best.get(email)?.[0] ?? 0)) best.set(email, r);
    }
  }
  return contacts.flatMap((c) => {
    const b = best.get(c.email.toLowerCase());
    return b && b[0] > (STATUS_RANK[c.status] ?? 0) ? [{ id: c.id, status: b[1] }] : [];
  });
}

/** Reads Resend and updates OutreachContact. Returns how many contacts changed. */
export async function syncDelivery(): Promise<{ read: number; changed: number }> {
  if (!process.env.RESEND_API_KEY) throw new Error("Resend is not set up here");
  const resend = new Resend(process.env.RESEND_API_KEY);
  const sent: Sent[] = [];
  let after: string | undefined;
  // ponytail: reads the newest 2,000 emails each time; remember the last one read if we ever send more than that in a month.
  for (let page = 0; page < 20; page++) {
    const { data, error } = await resend.emails.list({ limit: 100, ...(after ? { after } : {}) });
    if (error) throw new Error(error.message);
    sent.push(...data.data);
    after = data.data.at(-1)?.id;
    if (!data.has_more || !after) break;
    await new Promise((r) => setTimeout(r, 250)); // Resend's request limit
  }
  const changes = deliveryChanges(await db.outreachContact.findMany({ where: { emailedAt: { not: null } }, select: { id: true, email: true, status: true } }), sent);
  for (const status of new Set(changes.map((c) => c.status))) {
    const id = { in: changes.filter((c) => c.status === status).map((c) => c.id) };
    // Someone who reported us as spam is never written to again.
    await db.outreachContact.updateMany({ where: { id }, data: { status, ...(status === "complained" ? { suppressed: true } : {}) } });
  }
  return { read: sent.length, changed: changes.length };
}
