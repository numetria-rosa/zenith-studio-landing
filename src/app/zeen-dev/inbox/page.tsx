import { notFound } from "next/navigation";
import { PageHeader } from "@/components/zeen";
import { Shell } from "@/components/zeen/shell/Shell";
import { InboxView, type ChatItem, type Thread } from "@/app/(dashboard)/zeen/[agencyId]/inbox/InboxView";
import { SIDEBAR, TEAM } from "../sample";

export const metadata = { title: "Zeen inbox preview (development only)", robots: { index: false, follow: false } };

const chat = (id: string, name: string, color: string, preview: string, time: string, over: Partial<ChatItem>): ChatItem => ({ id, name, color, preview, time, status: "AI", waiting: false, assigneeId: null, hot: false, category: null, stageLabel: null, stageColor: null, search: name.toLowerCase(), ...over });

const CHATS: ChatItem[] = [
  chat("e", "Emma Clarke", "#3DDC97", "Yes please, 2 adults!", "09:12", { status: "HUMAN", waiting: true, assigneeId: "s", hot: true, category: "booking" }),
  chat("d", "Daniel & Priya", "#C7B0FF", "Can someone call us about the villa?", "07:42", { status: "HUMAN", waiting: true, category: "person" }),
  chat("h", "Hughes family", "#FFD27A", "Is the Orlando price per person?", "08:55", { status: "HUMAN", waiting: true, stageLabel: "Quote sent", stageColor: "#FFD27A", category: "knowledge" }),
  chat("m", "Marcus Webb", "#FF9BB0", "Our transfer details are wrong and nobody called.", "08:31", { status: "HUMAN", waiting: true, category: "complaint" }),
  chat("c", "Lena Fischer", "#C7B0FF", "My father passed away, we have to cancel.", "08:20", { status: "HUMAN", waiting: true, category: "cancellation" }),
  chat("k", "Sam Taylor", "#9BDDFF", "Do you include travel insurance?", "08:10", { status: "HUMAN", waiting: true, category: "knowledge" }),
  chat("p", "Priya Shah", "#FFD27A", "I want a refund for the deposit.", "07:58", { status: "HUMAN", waiting: true, category: "payment" }),
];

const THREAD: Thread = {
  id: "e", contactId: "ce", name: "Emma Clarke", firstName: "Emma", color: "#3DDC97", status: "HUMAN", assigneeId: "s", hot: true, category: "booking", source: "via Instagram ad",
  summary: [["Destination", "Bali · Seminyak"], ["Dates", "14–21 Jun"], ["Travellers", "2 adults"], ["Budget", "~£2,500"], ["From", "London"], ["Trip", "Bali Escape"], ["Wants", "Beach villa"], ["Value", "£2,380"]],
  entries: [
    { kind: "msg", id: "1", who: "customer", body: "Hi! Any 7-night Bali deals for 2 people in June?", time: "02:14", template: false },
    { kind: "msg", id: "2", who: "ai", body: "Yes! Our Bali Escape is £1,190 per person with return flights from London. Shall I hold 14 June for you?", time: "02:14", template: false },
    { kind: "msg", id: "3", who: "customer", body: "Yes please, 2 adults! Is a beach villa possible?", time: "09:10", template: false },
    { kind: "msg", id: "4", who: "ai", body: "Villas are a great choice. I've passed you to Sarah from our team to price the upgrade.", time: "09:10", template: false },
    { kind: "note", id: "n", author: "Sarah", body: "checking the villa upgrade price with the hotel before quoting.", time: "09:14" },
  ],
  window: { open: true, label: "Free reply window · 21h left" },
  lead: { id: "l", stage: "QUALIFIED", value: 2380, ownerId: "s", followUpAt: null, followUpLabel: "Today 14:00" },
  pastTrips: ["Lisbon · 2025"], language: "English", marketing: true, optedOut: false, quoteTitle: "Bali Escape", travelDates: "14 Jun", party: { adults: 2, children: 0, infants: 0 }, exportHref: "#",
};

/** The inbox with the design's sample chat, for checking against TtInbox without a database. Development only: it does not exist in production. */
export default function ZeenDevInbox() {
  if (process.env.NODE_ENV === "production") notFound();
  return (
    <Shell sidebar={SIDEBAR}>
      <PageHeader title="Inbox" subtitle="Every WhatsApp conversation, shared with your team. Zeen answers, you step in when it matters." />
      <InboxView agencyId="preview" agencyName="Bluewave Travel" meId="s" isOwner chats={CHATS} thread={THREAD} team={TEAM} currency="GBP" quoteOptions={[]} paymentUrl="" openQuote={false} />
    </Shell>
  );
}
