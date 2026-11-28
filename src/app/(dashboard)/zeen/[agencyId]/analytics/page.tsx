import { requireTravelPage } from "@/lib/zeen/access";
import { asRange } from "@/lib/zeen/analytics";
import { loadAnalytics } from "@/lib/zeen/analytics-data";
import { AnalyticsView } from "./AnalyticsView";

export const metadata = { title: "Analytics" };

export default async function AnalyticsPage({ params, searchParams }: { params: Promise<{ agencyId: string }>; searchParams: Promise<{ range?: string }> }) {
  const { agencyId } = await params;
  await requireTravelPage(agencyId);
  const range = asRange((await searchParams).range);
  return <AnalyticsView base={`/zeen/${agencyId}`} range={range} data={await loadAnalytics(agencyId, range)} />;
}
