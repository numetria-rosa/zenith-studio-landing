"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { Card, GlassButton, Input, PrimaryButton, Select, ZIcon } from "@/components/zeen";
import { TripCover } from "@/components/zeen/kb/TripCover";
import type { Availability } from "@/lib/zeen/kb/trip";
import { useT } from "@/components/wa/i18n";

export type TripCardData = {
  id: string;
  name: string;
  destination: string;
  types: string[];
  cover: string | null;
  status: Availability | "draft";
  from: string | null;
  nights: string;
  summary: string;
  next: string | null;
  /** Lower-case text the search looks in: name, destination, hotels. */
  haystack: string;
};

const ALL = "";
const AVAIL: { value: string; label: string }[] = [
  { value: ALL, label: "Availability" },
  { value: "available", label: "Available" },
  { value: "few", label: "Few left" },
  { value: "sold_out", label: "Sold out" },
  { value: "request", label: "On request" },
  { value: "draft", label: "Draft" },
];

/** The Trips tab: search and three filters over the trip cards. */
export function TripsTab({ agencyId, trips }: { agencyId: string; trips: TripCardData[] }) {
  const tl = useT();
  const [q, setQ] = useState("");
  const [dest, setDest] = useState(ALL);
  const [type, setType] = useState(ALL);
  const [avail, setAvail] = useState(ALL);
  const destinations = useMemo(() => [...new Set(trips.map((t) => t.destination).filter(Boolean))].sort(), [trips]);
  const types = useMemo(() => [...new Set(trips.flatMap((t) => t.types))].sort(), [trips]);
  const shown = trips.filter((t) => (!q.trim() || t.haystack.includes(q.trim().toLowerCase())) && (!dest || t.destination === dest) && (!type || t.types.includes(type)) && (!avail || t.status === avail));

  if (trips.length === 0) {
    return (
      <Card className="flex flex-col items-center gap-3 px-6 py-14 text-center">
        <div className="text-[17px] font-semibold">{tl("No trips yet")}</div>
        <p className="m-0 max-w-[440px] text-[14px] leading-[1.5] text-mist">{tl("Add the trips you sell and Zeen will quote them from here. As soon as a trip is live, Zeen can use its prices, dates and what’s included.")}</p>
        <div className="mt-2 flex gap-[10px]">
          <GlassButton href={`/zeen/${agencyId}/kb?tab=import`}>
            <ZIcon name="upload" size={16} className="text-soft" />
            {tl("Import")}
          </GlassButton>
          <PrimaryButton href={`/zeen/${agencyId}/kb/trips/new`}>
            <ZIcon name="plus" size={16} strokeWidth={2} />
            {tl("Add a trip")}
          </PrimaryButton>
        </div>
      </Card>
    );
  }

  return (
    <>
      <div className="mb-4 flex gap-2">
        <div className="relative w-[300px] shrink-0">
          <span className="absolute left-[13px] top-3 text-mist"><ZIcon name="search" size={17} /></span>
          <Input aria-label={tl("Search trips")} placeholder={tl("Search trips, destinations, hotels")} value={q} onChange={(e) => setQ(e.target.value)} className="h-10! pl-[38px]! text-[14px]!" />
        </div>
        <Select variant="pill" aria-label={tl("Destination")} value={dest} onChange={setDest} options={[{ value: ALL, label: "All destinations" }, ...destinations.map((d) => ({ value: d, label: d }))]} />
        <Select variant="pill" aria-label={tl("Trip type")} value={type} onChange={setType} options={[{ value: ALL, label: "All trip types" }, ...types.map((d) => ({ value: d, label: d }))]} />
        <Select variant="pill" aria-label={tl("Availability")} value={avail} onChange={setAvail} options={AVAIL} />
      </div>
      {shown.length === 0 ? (
        <p className="m-0 py-10 text-center text-[14px] text-mist">{tl("No trips match. Clear a filter or search for something else.")}</p>
      ) : (
        <div className="grid grid-cols-3 gap-[14px]">
          {shown.map((t) => (
            <Link key={t.id} href={`/zeen/${agencyId}/kb/trips/${t.id}/edit`} aria-label={`Edit ${t.name}`} className="block overflow-hidden rounded-[22px] border border-[rgba(255,255,255,0.09)] bg-card text-frost no-underline shadow-[inset_0_1px_0_rgba(255,255,255,0.05)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan">
              <TripCover types={t.types} status={t.status} destination={t.destination || "Destination"} cover={t.cover} />
              <div className="px-4 py-[14px]">
                <div className="text-[16.5px] font-semibold">{t.name}</div>
                <div className="mt-1 flex items-baseline gap-[6px]">
                  {t.from ? (
                    <>
                      <span className="text-[12px] text-dim">{tl("from")}</span>
                      <span className="text-[22px] font-semibold text-mint-text">{t.from}</span>
                      <span className="text-[12px] text-dim">pp{t.nights ? ` · ${t.nights}` : ""}</span>
                    </>
                  ) : (
                    <span className="text-[14px] text-dim">{tl("No price yet")}</span>
                  )}
                </div>
                <div className="mt-[10px] flex gap-[14px] border-t border-[rgba(255,255,255,0.06)] pt-[10px] text-[12.5px] text-mist">
                  {t.summary && <span>{t.summary}</span>}
                  {t.next && <span>{tl("Next")} {t.next}</span>}
                  {!t.summary && !t.next && <span>{tl("Nothing else yet")}</span>}
                </div>
              </div>
            </Link>
          ))}
        </div>
      )}
    </>
  );
}
