"use client";

import { FOCUS } from "./buttons";
import { ZIcon } from "./icons";
import { cx, nextChipState, toggleChipState, type ChipState } from "./logic";
import { useTr } from "@/components/wa/i18n";

export type ChipItem = { id: string; label: string; state: ChipState };

const STATE_WORD: Record<ChipState, string> = { unset: "not chosen", included: "included", excluded: "not included" };

/* Two looks, both copied from the source: "trip" is the Add trip Included step (40px, three states with an icon on the left), "package" is the
   New package Included step (36px, included or not chosen). Both are spans with a fixed height plus a border in the design, so they are
   content-box here too (42px and 38px in total). */
const TRIP: Record<ChipState, string> = {
  included: "border-[rgba(61,220,151,0.5)] bg-[rgba(61,220,151,0.10)] text-mint-text",
  excluded: "border-[rgba(255,92,122,0.45)] bg-[rgba(255,92,122,0.08)] text-ember-text",
  unset: "border-[rgba(255,255,255,0.12)] text-mist",
};
const PACKAGE: Record<ChipState, string> = {
  included: "border-[#3DDC9788] bg-[#3DDC971A] text-frost",
  excluded: "border-[rgba(255,255,255,0.12)] bg-[rgba(255,255,255,0.03)] text-mist",
  unset: "border-[rgba(255,255,255,0.12)] bg-[rgba(255,255,255,0.03)] text-mist",
};

export function Chip({ label, state, size = "trip", onClick }: { label: string; state: ChipState; size?: "trip" | "package"; onClick?: () => void }) {
  const tr = useTr();
  const trip = size === "trip";
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={`${label}, ${STATE_WORD[state]}`}
      data-state={state}
      className={cx("box-content inline-flex cursor-pointer items-center gap-[7px] rounded-full border", trip ? `h-10 pl-[11px] pr-[14px] text-[14px] ${TRIP[state]}` : `h-9 px-[14px] text-[13.5px] ${PACKAGE[state]}`, FOCUS)}
    >
      {trip && (state === "included" ? <ZIcon name="check" size={14} strokeWidth={2.4} /> : state === "excluded" ? <ZIcon name="x" size={14} strokeWidth={2.4} /> : <ZIcon name="plus" size={14} strokeWidth={2.4} />)}
      {!trip && state === "included" && <ZIcon name="check" size={13} strokeWidth={2.6} className="text-mint" />}
      {tr(label)}
    </button>
  );
}

/** A wrapping group of chips. Trip chips go not chosen, included, not included and back; package chips only toggle included. */
export function ChipCycle({ items, onChange, size = "trip", className }: { items: ChipItem[]; onChange: (id: string, next: ChipState) => void; size?: "trip" | "package"; className?: string }) {
  return (
    <div role="group" className={cx("flex flex-wrap gap-2", className)}>
      {items.map((it) => (
        <Chip key={it.id} label={it.label} state={it.state} size={size} onClick={() => onChange(it.id, size === "trip" ? nextChipState(it.state) : toggleChipState(it.state))} />
      ))}
    </div>
  );
}
