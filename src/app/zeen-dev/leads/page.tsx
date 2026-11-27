import { notFound } from "next/navigation";
import { Shell } from "@/components/zeen/shell/Shell";
import { LeadsBoard } from "@/app/(dashboard)/zeen/[agencyId]/leads/LeadsBoard";
import type { LeadCard } from "@/lib/zeen/crm";
import type { Stage } from "@/lib/zeen/leads";
import { SIDEBAR, TEAM } from "../sample";

export const metadata = { title: "Zeen leads preview (development only)", robots: { index: false, follow: false } };

const lead = (id: string, name: string, color: string, stage: Stage, destination: string, tripType: string, travelDates: string, travelers: number, value: number, flag: LeadCard["flag"] = null): LeadCard => ({ id, conversationId: id, name, color, stage, hot: false, destination, tripType, travelDates, travelers, value, budget: null, ownerId: null, flag, updatedAt: "2027-03-10T12:00:00.000Z" });

const LEADS: LeadCard[] = [
  lead("1", "Oliver Grant", "#9BDDFF", "NEW", "Dubai", "City break", "Mar", 2, 1800, { kind: "qualifying", text: "Zeen qualifying", color: "#5CC8FF" }),
  lead("2", "Patel group", "#FFD27A", "NEW", "Dubai", "Group", "Apr", 8, 9600, { kind: "needs_you", text: "Asked for a call", color: "#FFD27A" }),
  lead("3", "Emma Clarke", "#3DDC97", "QUALIFIED", "Bali", "Beach", "14 Jun", 2, 2380, { kind: "follow_today", text: "Follow up 14:00", color: "#FFD27A" }),
  lead("4", "Daniel & Priya", "#C7B0FF", "QUALIFIED", "Maldives", "Honeymoon", "Sep", 2, 6900, { kind: "needs_you", text: "Wants a call", color: "#FFD27A" }),
  lead("5", "Lena Fischer", "#9BDDFF", "QUALIFIED", "Alps", "Ski", "Jan", 4, 4400),
  lead("6", "Hughes family", "#FFD27A", "QUOTE_SENT", "Orlando", "Family", "Aug", 4, 5200, { kind: "expires", text: "Expires today", color: "#FF9BB0" }),
  lead("7", "Marco Rossi", "#9BDDFF", "QUOTE_SENT", "Iceland", "Tour", "Feb", 4, 3100, { kind: "quiet", text: "Quiet 2 days", color: "#A9AEBA" }),
  lead("8", "Sophie Laurent", "#FF9BB0", "DEPOSIT_PAID", "Santorini", "Cruise", "Jul", 2, 3640, { kind: "follow", text: "Balance due 12 May", color: "#5CC8FF" }),
  lead("9", "Ahmed Khan", "#7FF0BD", "BOOKED", "Makkah", "Umrah", "Mar", 3, 4050, { kind: "departs", text: "Departs in 18 days", color: "#3DDC97" }),
  lead("10", "Chloe Martin", "#C7B0FF", "BOOKED", "Lisbon", "City break", "Dec", 2, 980),
  lead("11", "Tom Reed", "#A9AEBA", "LOST", "Bali", "Beach", "Aug", 2, 2400),
];

/** The leads board with the design's sample cards, for checking against TtLeads without a database. A move here fails to save
    (there is no such agency), which shows the snap-back and the message. Development only: it does not exist in production. */
export default function ZeenDevLeads() {
  if (process.env.NODE_ENV === "production") notFound();
  return (
    <Shell sidebar={SIDEBAR}>
      <LeadsBoard agencyId="preview" leads={LEADS} team={TEAM} currency="GBP" meId="s" />
    </Shell>
  );
}
