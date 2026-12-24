/* The shared inbox: which tab a chat belongs to, and WhatsApp's 24-hour free-reply window. */

export const WINDOW_MS = 24 * 60 * 60 * 1000;

export type ReplyWindow = { open: boolean; msLeft: number; label: string };

/** Free-form replies are only allowed within 24 hours of the customer's last message; after that only approved templates
    (developers.facebook.com/documentation/business-messaging/whatsapp/messages/send-messages). */
export function replyWindow(lastCustomerMessageAt: Date | null, now = new Date()): ReplyWindow {
  const msLeft = lastCustomerMessageAt ? Math.max(0, lastCustomerMessageAt.getTime() + WINDOW_MS - now.getTime()) : 0;
  if (msLeft <= 0) return { open: false, msLeft: 0, label: "Free reply window closed" };
  const hours = Math.floor(msLeft / 3_600_000);
  const mins = Math.max(1, Math.floor(msLeft / 60_000));
  return { open: true, msLeft, label: `Free reply window · ${hours >= 1 ? `${hours}h` : `${mins}m`} left` };
}

export const INBOX_TABS = ["needs", "mine", "zeen"] as const;
export type InboxTab = (typeof INBOX_TABS)[number];

export type TabInput = { status: "AI" | "HUMAN" | "CLOSED"; waiting: boolean; assigneeId: string | null };

/** "Needs you": waiting on a person. "Mine": assigned to me and with the team. "Zeen": Zeen is answering. */
export function inInboxTab(c: TabInput, tab: InboxTab, meId: string): boolean {
  if (tab === "needs") return c.waiting;
  if (tab === "mine") return c.status === "HUMAN" && c.assigneeId === meId;
  return c.status === "AI";
}

export function tabCounts(list: TabInput[], meId: string): Record<InboxTab, number> {
  return { needs: list.filter((c) => inInboxTab(c, "needs", meId)).length, mine: list.filter((c) => inInboxTab(c, "mine", meId)).length, zeen: list.filter((c) => inInboxTab(c, "zeen", meId)).length };
}

/** The tab to open: the one asked for, else the first that has the chat being looked at, else "Needs you" when there is something in it. */
export function startingTab(list: (TabInput & { id: string })[], meId: string, activeId: string | null): InboxTab {
  const active = list.find((c) => c.id === activeId);
  if (active) return INBOX_TABS.find((t) => inInboxTab(active, t, meId)) ?? "mine";
  const counts = tabCounts(list, meId);
  return counts.needs ? "needs" : counts.mine ? "mine" : "zeen";
}

/** Splits a message so every other part is a price, such as "£1,190 per person". */
export const splitPrices = (text: string) => text.split(/((?:[£$€]|\b(?:AED|SAR|SEK|ZAR|TND)\s)\s?\d(?:[\d,.\u00a0\u202f]*\d)?(?: per person)?|\b\d[\d,.\u00a0\u202f ]*\s?kr(?!\p{L})(?: per person)?)/gu);

/** Splits a message so every other part is text WhatsApp shows in bold (written *like this*), without the asterisks. */
export const splitBold = (text: string) => text.split(/\*([^*\s](?:[^*\n]*[^*\s])?)\*/g);
