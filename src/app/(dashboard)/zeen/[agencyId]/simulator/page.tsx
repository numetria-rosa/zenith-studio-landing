import { db } from "@/lib/db";
import { LANGUAGES } from "@/lib/whatsapp-umrah/agent/types";
import { requireTravelPage } from "@/lib/zeen/access";
import { cleanRules } from "@/lib/zeen/agent-rules";
import { cleanFaq } from "@/lib/zeen/kb/faq";
import { agencyCurrency, countDocs, countOpenUnanswered, listDocs } from "@/lib/zeen/kb/store";
import { cleanTrip } from "@/lib/zeen/kb/trip";
import { handoffSummary, testQuestions } from "@/lib/zeen/simulator";
import { SetupRail } from "./SetupRail";
import { SimulatorChat } from "./SimulatorChat";

export const metadata = { title: "Simulator" };

export default async function SimulatorPage({ params }: { params: Promise<{ agencyId: string }> }) {
  const { agencyId } = await params;
  const { agency } = await requireTravelPage(agencyId);
  const [settings, counts, unanswered, currency, trips, packages, faqs] = await Promise.all([
    db.waAgentSettings.findUnique({ where: { agencyId }, select: { tone: true, languagesEnabled: true, awayMode: true, handoffRules: true } }),
    countDocs(agencyId),
    countOpenUnanswered(agencyId),
    agencyCurrency(agencyId),
    listDocs(agencyId, "TRIP"),
    listDocs(agencyId, "GROUP_PACKAGE"),
    listDocs(agencyId, "FAQ"),
  ]);
  const live = <T extends { status: string }>(docs: T[]) => docs.filter((d) => d.status === "LIVE");
  const questions = testQuestions({ trips: live(trips).map((d) => cleanTrip(d.fields)), packages: live(packages).map((d) => d.title), faqs: live(faqs).map((d) => cleanFaq(d.fields).question), currency });
  const data = {
    tone: settings?.tone === "FORMAL" ? "Formal" : "Warm",
    languages: (settings?.languagesEnabled ?? [...LANGUAGES]).map((l) => l.toUpperCase()).join(" · "),
    hours: settings?.awayMode === "AWAY_MESSAGE_ONLY" ? "Office hours only" : "Open 24/7",
    handoff: handoffSummary(cleanRules(settings?.handoffRules, currency), currency),
    counts: [
      { label: "Trips", value: counts.TRIP },
      { label: "Packages", value: counts.GROUP_PACKAGE },
      { label: "FAQs & policies", value: counts.FAQ },
      { label: "General info", value: counts.INFO },
      { label: "Unanswered", value: unanswered, amber: true },
    ],
  };
  return <SimulatorChat agencyId={agencyId} agencyName={agency.name} questions={questions} rail={<SetupRail base={`/zeen/${agencyId}`} data={data} />} />;
}
