import { notFound } from "next/navigation";
import { auth } from "@/lib/auth";
import { requireTravelPage } from "@/lib/zeen/access";
import { marketForWhopPlanId } from "@/lib/whatsapp-umrah/whop-plans";
import { loadOverview } from "@/lib/zeen/overview-data";
import { OverviewView } from "./OverviewView";

/* Overview: what needs the team now, how the week is going, what Zeen did while they were away, and the setup steps
   (the same connect and pause controls as the Umrah agent). */

export const metadata = { title: "Overview" };

export default async function OverviewPage({ params, searchParams }: { params: Promise<{ agencyId: string }>; searchParams: Promise<{ all?: string }> }) {
  const session = await auth();
  if (!session?.user?.id) notFound();
  const { agencyId } = await params;
  const showAll = (await searchParams).all === "1";
  const { agency } = await requireTravelPage(agencyId);
  const overview = await loadOverview(agencyId, `/zeen/${agencyId}`);
  return <OverviewView agencyId={agencyId} agency={agency} email={session.user.email ?? ""} market={marketForWhopPlanId(agency.subscription?.whopPlanId)} overview={overview} showAll={showAll} />;
}
