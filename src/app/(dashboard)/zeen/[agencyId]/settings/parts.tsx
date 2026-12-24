import type { ReactNode } from "react";
import { Card, ZIcon, type ZIconName } from "@/components/zeen";
import { useTr } from "@/components/wa/i18n";

export const SECTIONS = [
  { id: "agency", label: "Agency info", icon: "house", color: "#9BDDFF" },
  { id: "agent", label: "Agent", icon: "user", color: "#5CC8FF" },
  { id: "languages", label: "Languages", icon: "globe", color: "#C7B0FF" },
  { id: "hours", label: "Hours", icon: "clock", color: "#FFD27A" },
  { id: "handoff", label: "Handoff", icon: "userCheck", color: "#FF9BB0" },
  { id: "team", label: "Team", icon: "people", color: "#5CC8FF" },
  { id: "occasions", label: "Occasions", icon: "calendar", color: "#FFD27A" },
  { id: "whatsapp", label: "WhatsApp number", icon: "phoneBubble", color: "#3DDC97" },
  { id: "limit", label: "Reply limit", icon: "sparkle", color: "#3DDC97" },
  { id: "privacy", label: "Data & privacy", icon: "shield", color: "#C7B0FF" },
  { id: "billing", label: "Billing", icon: "card", color: "#7D8392" },
] as const satisfies readonly { id: string; label: string; icon: ZIconName; color: string }[];

export type SectionId = (typeof SECTIONS)[number]["id"];

export function Section({ id, title, intro, children }: { id: SectionId; title?: string; intro: ReactNode; children: ReactNode }) {
  const tr = useTr();
  const s = SECTIONS.find((x) => x.id === id)!;
  return (
    <Card as="section" id={id} aria-labelledby={`${id}-title`} className="scroll-mt-6 px-6 py-[22px]">
      <div className="mb-[18px] flex gap-[14px]">
        <span className="inline-flex size-[38px] shrink-0 items-center justify-center rounded-xl border" style={{ background: `${s.color}1A`, borderColor: `${s.color}40`, color: s.color }}><ZIcon name={s.icon} size={18} /></span>
        <div>
          <h2 id={`${id}-title`} className="m-0 text-[17px] font-semibold">{tr(title ?? s.label)}</h2>
          <div className="mt-[3px] text-[13.5px] text-mist">{tr(intro)}</div>
        </div>
      </div>
      {children}
    </Card>
  );
}
