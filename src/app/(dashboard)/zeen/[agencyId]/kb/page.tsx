import { billingFor } from "@/lib/zeen/billing";
import { plural as pluralOf } from "@/lib/whatsapp-umrah/plural";
import { smartImportAllowed } from "@/lib/zeen/plans";
import { requireTravelPage } from "@/lib/zeen/access";
import { GlassButton, PageHeader, PrimaryButton, ZIcon } from "@/components/zeen";
import { db } from "@/lib/db";
import { agencyCurrency, countDocs, countOpenUnanswered, featureVotes, kbUseCounts, listDocs, listOpenUnanswered, startOfMonth } from "@/lib/zeen/kb/store";
import { cleanTrip, fromPrice, nextDeparture, nightsLabel, shortDay, tripAvailability, tripSummaryLine } from "@/lib/zeen/kb/trip";
import { formatMoney } from "@/lib/zeen/kb/money";
import { asKbTab, type KbTab } from "@/lib/zeen/kb/tabs";
import { cleanFaq } from "@/lib/zeen/kb/faq";
import { INFO_TYPES, STANDARD_INFO, cleanInfo, defaultInfoTitle, emptyInfo, type InfoType } from "@/lib/zeen/kb/info";
import { cleanPackage } from "@/lib/zeen/kb/package";
import { timeAgo } from "@/lib/zeen/time";
import { cleanCustomTrips } from "@/lib/zeen/kb/custom";
import { CustomTripsTab } from "./CustomTripsTab";
import { KbTabs } from "./KbTabs";
import { PackagesTab, type PackageCardData } from "./PackagesTab";
import { FaqsTab, type FaqRow } from "./FaqsTab";
import { ImportTab, type ImportHistoryRow } from "./ImportTab";
import { InfoTab, type InfoCard } from "./InfoTab";
import { UnansweredTab, type UnansweredRow } from "./UnansweredTab";
import { TripsTab, type TripCardData } from "./TripsTab";
import { getT } from "@/lib/whatsapp-umrah/ui-lang-server";

export const metadata = { title: "Knowledge base" };


const ADD: Record<KbTab, { label: string; path: string }> = {
  trips: { label: "Add a trip", path: "kb/trips/new" },
  packages: { label: "New package", path: "kb/packages/new" },
  custom: { label: "Add a trip", path: "kb/trips/new" },
  faqs: { label: "Add an FAQ", path: "kb/faqs/new" },
  info: { label: "Add info", path: "kb/info/new" },
  unanswered: { label: "Add a trip", path: "kb/trips/new" },
  import: { label: "Add a trip", path: "kb/trips/new" },
};

export default async function KnowledgeBasePage({ params, searchParams }: { params: Promise<{ agencyId: string }>; searchParams: Promise<{ tab?: string }> }) {
  const tl = await getT();
  const { agencyId } = await params;
  await requireTravelPage(agencyId);
  const { tab: raw } = await searchParams;
  const tab = asKbTab(raw);
  const [counts, unanswered, custom] = await Promise.all([countDocs(agencyId), countOpenUnanswered(agencyId), db.waAgentSettings.findUnique({ where: { agencyId }, select: { customTrips: true } }).then((s) => cleanCustomTrips(s?.customTrips))]);
  const add = ADD[tab];

  return (
    <>
      <PageHeader
        title={tl("Knowledge base")}
        subtitle={tl("Everything Zeen knows. Zeen only answers from what's here, so keep it up to date.")}
        actions={
          <>
            <GlassButton href={`/zeen/${agencyId}/kb?tab=import`}>
              <ZIcon name="upload" size={16} className="text-soft" />
              {tl("Import")}
            </GlassButton>
            <PrimaryButton href={`/zeen/${agencyId}/${add.path}`}>
              <ZIcon name="plus" size={16} strokeWidth={2} />
              {tl(add.label)}
            </PrimaryButton>
          </>
        }
      />
      <KbTabs agencyId={agencyId} tab={tab} counts={{ trips: counts.TRIP, packages: counts.GROUP_PACKAGE, custom: custom.on ? tl("On") : tl("Off"), faqs: counts.FAQ, info: counts.INFO, unanswered }}>
        {tab === "trips" && <TripsPanel agencyId={agencyId} />}
        {tab === "packages" && <PackagesPanel agencyId={agencyId} />}
        {tab === "custom" && <CustomTripsTab agencyId={agencyId} initial={custom} currency={await agencyCurrency(agencyId)} />}
        {tab === "faqs" && <FaqsPanel agencyId={agencyId} />}
        {tab === "info" && <InfoPanel agencyId={agencyId} />}
        {tab === "unanswered" && <UnansweredPanel agencyId={agencyId} />}
        {tab === "import" && <ImportPanel agencyId={agencyId} />}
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

async function PackagesPanel({ agencyId }: { agencyId: string }) {
  const [docs, tripDocs, currency] = await Promise.all([listDocs(agencyId, "GROUP_PACKAGE"), listDocs(agencyId, "TRIP"), agencyCurrency(agencyId)]);
  const trips = tripDocs.map((d) => ({ id: d.id, title: d.title, fields: cleanTrip(d.fields) }));
  const packages: PackageCardData[] = docs.map((d) => {
    const fields = cleanPackage(d.fields);
    return { id: d.id, status: d.status, fields, trip: trips.find((t) => t.id === fields.tripRef) ?? null };
  });
  return <PackagesTab agencyId={agencyId} currency={currency} packages={packages} trips={trips} />;
}

async function FaqsPanel({ agencyId }: { agencyId: string }) {
  const [docs, used] = await Promise.all([listDocs(agencyId, "FAQ"), kbUseCounts(agencyId, startOfMonth())]);
  const faqs: FaqRow[] = docs.map((d) => ({ id: d.id, status: d.status, fields: cleanFaq(d.fields), used: used[d.id] ?? 0 }));
  return <FaqsTab agencyId={agencyId} faqs={faqs} />;
}

/** The six standard cards first (empty until filled in), then any extra ones. A second card of a standard type shows as an extra. */
async function InfoPanel({ agencyId }: { agencyId: string }) {
  const [docs, agency] = await Promise.all([listDocs(agencyId, "INFO"), db.waAgency.findUnique({ where: { id: agencyId }, select: { name: true, country: true } })]);
  const parsed = docs.map((d) => ({ doc: d, fields: cleanInfo(d.fields) }));
  const used = new Set<string>();
  const cards: InfoCard[] = STANDARD_INFO.map((type) => {
    const hit = parsed.find((p) => p.fields.type === type);
    if (hit) used.add(hit.doc.id);
    return { key: type, id: hit?.doc.id ?? null, status: hit?.doc.status ?? null, type, fields: hit?.fields ?? emptyInfo(type), defaultTitle: defaultInfoTitle(type, agency?.name ?? "your agency", agency?.country ?? "GB") };
  });
  for (const p of parsed) if (!used.has(p.doc.id)) cards.push({ key: p.doc.id, id: p.doc.id, status: p.doc.status, type: (INFO_TYPES as readonly string[]).includes(p.fields.type) ? (p.fields.type as InfoType) : "other", fields: p.fields, defaultTitle: p.doc.title });
  return <InfoTab agencyId={agencyId} cards={cards} />;
}

async function UnansweredPanel({ agencyId }: { agencyId: string }) {
  const [open, answered] = await Promise.all([listOpenUnanswered(agencyId), db.waUnansweredQuestion.count({ where: { agencyId, status: "SAVED", resolvedAt: { gte: startOfMonth() } } })]);
  const rows: UnansweredRow[] = open.map((q) => ({ id: q.id, question: q.question, count: q.count, ago: timeAgo(q.lastAskedAt), by: q.lastAskedBy }));
  return <UnansweredTab agencyId={agencyId} rows={rows} answeredThisMonth={answered} />;
}

async function ImportPanel({ agencyId }: { agencyId: string }) {
  const tl = await getT();
  const { userId } = await requireTravelPage(agencyId);
  const [sub, me, currency] = await Promise.all([db.waSubscription.findUnique({ where: { agencyId } }), db.waMembership.findFirst({ where: { agencyId, userId }, select: { role: true } }), agencyCurrency(agencyId)]);
  const smart = { allowed: smartImportAllowed(sub), upgrade: sub ? billingFor(sub, currency).upgrade : null, isOwner: me?.role === "OWNER" };
  const [votes, imports] = await Promise.all([featureVotes(agencyId), db.waImport.findMany({ where: { agencyId, status: { not: "CANCELLED" } }, orderBy: { createdAt: "desc" }, take: 20, include: { rows: { select: { kind: true, issues: true, include: true } } } })]);
  const history: ImportHistoryRow[] = imports.map((i) => {
    const n = (k: string) => i.rows.filter((r) => r.kind === k).length;
    const parts = [["trip", "trip"], ["package", "package"], ["faq", "FAQ"], ["info", "info card"]].flatMap(([k, w]) => (n(k!) ? [pluralOf(tl, n(k!), w!)] : []));
    const need = i.rows.filter((r) => ((r.issues as string[] | null) ?? []).some((x) => x !== "Duplicate")).length;
    const matching = i.status === "MAPPING";
    return { id: i.id, filename: i.filename, summary: matching ? tl("Smart import") : parts.join(" · ") || tl("Nothing"), state: matching ? { text: tl("Waiting for your matches"), tone: "amber" as const } : i.status === "REVIEW" ? { text: tl("Waiting for your review"), tone: "amber" as const } : need ? { text: tl("{n} need checking", { n: need }), tone: "amber" as const } : { text: tl("All checked"), tone: "mint" as const }, ago: timeAgo(i.createdAt), href: matching ? `/zeen/${agencyId}/kb/import/${i.id}/match` : i.status === "REVIEW" ? `/zeen/${agencyId}/kb/import/${i.id}` : null };
  });
  return <ImportTab agencyId={agencyId} votes={votes} history={history} smart={smart} />;
}
