import type { ReactNode } from "react";
import { COVER_DOTS, tripGradient } from "@/lib/zeen/kb/look";
import type { Availability } from "@/lib/zeen/kb/trip";
import { ZIcon } from "../icons";
import { Pill } from "../surfaces";
import { useT } from "@/components/wa/i18n";

/** The status pill on a trip: Available, Few left, Sold out, On request, or Draft. */
export function StatusPill({ status, text: override }: { status: Availability | "draft"; text?: string }) {
  const [color, text] = status === "available" ? ["#3DDC97", "Available"] : status === "few" ? ["#FFD27A", "Few left"] : status === "sold_out" ? ["#FF9BB0", "Sold out"] : status === "request" ? ["#5CC8FF", "On request"] : ["#7D8392", "Draft"];
  return (
    <Pill color={color} dot>
      {override ?? text}
    </Pill>
  );
}

/** The 96px cover at the top of a trip card: gradient (or the picture), a dot texture, type and status pills, and the destination. */
export function TripCover({ types, label, status, statusText, destination, cover }: { types: string[]; label?: string; status: Availability | "draft"; /** Replaces the status word, e.g. "Live" for a package. */ statusText?: string; destination: ReactNode; cover?: string | null }) {
  const t = useT();
  return (
    <div className="relative box-border h-24 px-4 py-[14px]" style={{ background: tripGradient(types) }}>
      {cover && (
        // eslint-disable-next-line @next/next/no-img-element -- a small data URL stored with the trip
        <img src={cover} alt="" className="absolute inset-0 size-full object-cover opacity-60" />
      )}
      <div className="absolute inset-0" style={{ backgroundImage: COVER_DOTS, backgroundSize: "14px 14px" }} />
      <div className="relative flex justify-between">
        <Pill variant="onImage">{label ?? types[0] ?? t("Trip")}</Pill>
        <StatusPill status={status} text={statusText} />
      </div>
      <div className="relative mt-5 flex items-center gap-[6px] text-[13px] text-[rgba(245,246,248,0.85)]">
        <ZIcon name="globe" size={14} />
        {destination}
      </div>
    </div>
  );
}
