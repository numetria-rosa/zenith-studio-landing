import { GlassButton, PageHeader, PrimaryButton, ZIcon } from "@/components/zeen";
import { countDocs, countOpenUnanswered, agencyCurrency, listDocs } from "@/lib/zeen/kb/store";
import { cleanTrip, fromPrice, nextDeparture, nightsLabel, shortDay, tripAvailability, tripSummaryLine } from "@/lib/zeen/kb/trip";
import { formatMoney } from "@/lib/zeen/kb/money";
import { asKbTab, type KbTab } from "@/lib/zeen/kb/tabs";
import { KbTabs } from "./KbTabs";
import { TripsTab, type TripCardData } from "./TripsTab";

export const metadata = { title: "Knowledge base" };

const ADD: Record<KbTab, { label: string; path: string }> = {
  trips: { label: "Add a trip", path: "kb/trips/new" },
  packages: { label: "New package", path: "kb/packages/new" },
  faqs: { label: "Add an FAQ", path: "kb/faqs/new" },
  info: { label: "Add info", path: "kb/info/new" },
  unanswered: { label: "Add a trip", path: "kb/trips/new" },
  import: { label: "Add a trip", path: "kb/trips/new" },
};

export default async function KnowledgeBasePage({ params, searchParams }: { params: Promise<{ agencyId: string }>; searchParams: Promise<{ tab?: string }> }) {
  const { agencyId } = await params;
  const { tab: raw } = await searchParams;
  const tab = asKbTab(raw);
  const [counts, unanswered] = await Promise.all([countDocs(agencyId), countOpenUnanswered(agencyId)]);
  const add = ADD[tab];

  return (
    <>
      <PageHeader
        title="Knowledge base"
        subtitle="Everything Zeen knows. She only answers from what's here, so keep it up to date."
        actions={
          <>
            <GlassButton href={`/zeen/${agencyId}/kb?tab=import`}>
              <ZIcon name="upload" size={16} className="text-soft" />
              Import
            </GlassButton>
            <PrimaryButton href={`/zeen/${agencyId}/${add.path}`}>
              <ZIcon name="plus" size={16} strokeWidth={2} />
              {add.label}
            </PrimaryButton>
          </>
        }
      />
      <KbTabs agencyId={agencyId} tab={tab} counts={{ trips: counts.TRIP, packages: counts.GROUP_PACKAGE, faqs: counts.FAQ, info: counts.INFO, unanswered }}>
        {tab === "trips" && <TripsPanel agencyId={agencyId} />}
      </KbTabs>
    </>
  );
}

async function TripsPanel({ agencyId }: { agencyId: string }) {
  const [docs, currency] = await Promise.all([listDocs(agencyId, "TRIP"), agencyCurrency(agencyId)]);
  const trips: TripCardData[] = docs.map((d) => {
    const t = cleanTrip(d.fields);
    const from = fromPrice(t);
    const next = nextDeparture(t);
    return {
      id: d.id,
      name: d.title,
      destination: t.destination,
      types: t.types,
      cover: t.cover,
      status: d.status === "LIVE" ? tripAvailability(t) : "draft",
      from: from === null ? null : formatMoney(from, currency),
      nights: nightsLabel(t.nights),
      summary: tripSummaryLine(t),
      next: next ? shortDay(next.date) : null,
      haystack: [d.title, t.destination, ...t.hotels.map((h) => h.name)].join(" ").toLowerCase(),
    };
  });
  return <TripsTab agencyId={agencyId} trips={trips} />;
}
