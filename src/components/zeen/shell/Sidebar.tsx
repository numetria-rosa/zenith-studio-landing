import { Avatar, Glass, MonoLabel } from "../surfaces";
import { AVATAR_COLORS } from "@/lib/zeen/shell";
import { ShellNav } from "./ShellNav";

export type SidebarProps = {
  base: string;
  agencyName: string;
  status: { color: string; text: string };
  phone: string | null;
  needsYou: number;
  unanswered: number;
  usage: { used: number; cap: number };
  team: { initial: string }[];
  me: { name: string; line: string };
};

/** The 256px sidebar from the design: agency, live status, nav, replies meter, team row. */
export function Sidebar({ base, agencyName, status, phone, needsYou, unanswered, usage, team, me }: SidebarProps) {
  const pct = usage.cap > 0 ? Math.min(100, (usage.used / usage.cap) * 100) : 0;
  return (
    <aside className="sticky top-0 box-border flex h-screen w-[256px] shrink-0 flex-col overflow-y-auto border-r border-[rgba(255,255,255,0.07)] bg-wa-sidebar px-4 pb-5 pt-6">
      <div className="flex items-center gap-3 px-2">
        <Avatar size={40} className="text-[17px]" style={{ background: "linear-gradient(135deg, #5CC8FF, #3DDC97)" }}>
          {agencyName.charAt(0).toUpperCase()}
        </Avatar>
        <div className="min-w-0">
          <div className="truncate text-[15px] font-semibold">{agencyName}</div>
          <MonoLabel className="mt-[3px] text-[10.5px]! tracking-[0.1em]!">AI AGENT · ZEEN</MonoLabel>
        </div>
      </div>

      <Glass className="mx-1 mb-4 mt-[18px] flex items-center gap-[10px] rounded-[14px] px-3 py-[11px]">
        <span className="size-2 shrink-0 rounded-[4px]" style={{ background: status.color, boxShadow: `0 0 10px ${status.color}` }} />
        <div className="min-w-0 flex-1 truncate text-[13.5px]">{status.text}</div>
        {phone && <span className="font-mono text-[11px] text-dim">{phone}</span>}
      </Glass>

      <ShellNav base={base} needsYou={needsYou} unanswered={unanswered} />

      <div className="mt-auto">
        <Glass className="rounded-2xl p-[14px]">
          <MonoLabel className="text-[10.5px]!">AI replies · this month</MonoLabel>
          <div className="mt-2 text-[18px] font-semibold">
            {usage.used.toLocaleString("en-GB")} <span className="text-[14px] font-normal text-dim">/ {usage.cap.toLocaleString("en-GB")}</span>
          </div>
          <div className="mt-[10px] h-[5px] overflow-hidden rounded-[3px] bg-[rgba(255,255,255,0.08)]" role="progressbar" aria-label="AI replies used this month" aria-valuemin={0} aria-valuemax={usage.cap} aria-valuenow={usage.used}>
            <div className="h-full min-w-[4px]" style={{ width: `${pct}%`, background: pct >= 80 ? "#FFD27A" : "#3DDC97" }} />
          </div>
        </Glass>
        <div className="flex items-center gap-3 px-2 pt-4">
          <div className="flex pl-2">
            {team.slice(0, 3).map((m, i) => (
              <Avatar key={i} size={28} className="-ml-2 box-content border-2 border-wa-sidebar text-[11px]" style={{ background: AVATAR_COLORS[i % AVATAR_COLORS.length] }}>
                {m.initial}
              </Avatar>
            ))}
          </div>
          <div className="min-w-0 flex-1">
            <div className="truncate text-[13.5px]">{me.name}</div>
            <div className="text-[12px] text-dim">{me.line}</div>
          </div>
        </div>
      </div>
    </aside>
  );
}
