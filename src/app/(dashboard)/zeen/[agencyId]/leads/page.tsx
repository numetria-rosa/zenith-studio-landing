import { requireTravelPage } from "@/lib/zeen/access";
import { listLeadCards, teamMembers } from "@/lib/zeen/crm";
import { agencyCurrency } from "@/lib/zeen/kb/store";
import { LeadsBoard } from "./LeadsBoard";

export const metadata = { title: "Leads" };

export default async function LeadsPage({ params }: { params: Promise<{ agencyId: string }> }) {
  const { agencyId } = await params;
  const { userId } = await requireTravelPage(agencyId);
  const [leads, team, currency] = await Promise.all([listLeadCards(agencyId), teamMembers(agencyId), agencyCurrency(agencyId)]);
  return <LeadsBoard agencyId={agencyId} leads={leads} team={team} currency={currency} meId={userId} />;
}
