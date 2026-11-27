import { notFound } from "next/navigation";
import type { ComponentProps } from "react";
import { Shell } from "@/components/zeen/shell/Shell";
import { OverviewView } from "@/app/(dashboard)/zeen/[agencyId]/OverviewView";
import { needsYouQueue, type QueueLead } from "@/lib/zeen/overview";
import { SIDEBAR } from "../sample";

export const metadata = { title: "Zeen overview preview (development only)", robots: { index: false, follow: false } };

type ViewProps = ComponentProps<typeof OverviewView>;

const lead = (conversationId: string, name: string, summary: string, value: string, over: Partial<QueueLead>): QueueLead => ({ conversationId, name, summary, value, hot: false, stage: "QUALIFIED", flagKind: null, waiting: false, ...over });

const QUEUE = needsYouQueue("/zeen/preview", {
  leads: [
    lead("e", "Emma Clarke", "Bali · 2 travellers · 14 Jun", "£2,380", { hot: true }),
    lead("h", "Hughes family", "Orlando · 4 travellers · Aug", "£5,200", { stage: "QUOTE_SENT", flagKind: "expires" }),
    lead("m", "Marco Rossi", "Iceland · 4 travellers · Feb", "£3,100", { stage: "QUOTE_SENT", flagKind: "quiet" }),
  ],
  waiting: [{ conversationId: "d", name: "Daniel & Priya", summary: "Maldives · 2 travellers · Sep", since: "Waiting since 07:42" }],
  questions: [{ id: "q", question: "Do you include travel insurance?", count: 4 }],
});

const overview = (finished: boolean): ViewProps["overview"] => ({
  currency: "GBP",
  queue: QUEUE,
  away: { chats: 23, answered: 19, handed: 4, busiest: 22, places: ["Bali", "Dubai", "French Alps"] },
  kpis: { enquiriesToday: 31, enquiriesDelta: 8, quotesToday: 6, quotesWeek: 22, bookingsWeek: 4, pipelineValue: 48200, pipelineCount: 27 },
  report: { enquiries: 186, outsideHours: 71, newLeads: 92, newLeadsValue: 128400, quotes: 54, bookings: 14, bookedValue: 31650 },
  destinations: [["Bali", 41], ["Dubai", 33], ["Maldives", 22], ["French Alps", 19], ["Orlando", 15], ["Santorini", 12]].map(([name, count]) => ({ name: name as string, count: count as number, pct: Math.round(((count as number) / 41) * 100) })),
  setup: { liveDocs: finished ? 24 : 0, counts: finished ? { TRIP: 12, GROUP_PACKAGE: 4, FAQ: 6, INFO: 2 } as ViewProps["overview"]["setup"]["counts"] : { TRIP: 0, GROUP_PACKAGE: 0, FAQ: 0, INFO: 0 } as ViewProps["overview"]["setup"]["counts"], tested: finished, tone: "WARM", languages: 2, open247: true, hasSettings: finished },
});

/** The Overview with the design's sample numbers, for checking against TtToday without a database. Add ?setup=1 to see it with
    the setup steps unfinished. Development only: it does not exist in production. */
export default async function ZeenDevOverview({ searchParams }: { searchParams: Promise<{ setup?: string }> }) {
  if (process.env.NODE_ENV === "production") notFound();
  const finished = (await searchParams).setup !== "1";
  // A pending connect request keeps the connect panel from needing a database.
  const agency = { id: "preview", name: "Bluewave Travel", status: "LIVE", agentPausedAt: null, manualConnectRequests: [{ createdAt: new Date("2027-03-01") }], whatsapp: { status: "CONNECTED", displayPhoneNumber: "+44 [number]", lastError: null } } as unknown as ViewProps["agency"];
  return (
    <Shell sidebar={SIDEBAR}>
      <OverviewView agencyId="preview" agency={agency} email="preview@example.com" market={null} overview={overview(finished)} showAll={false} />
    </Shell>
  );
}
