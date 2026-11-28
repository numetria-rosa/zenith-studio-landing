import { LanguageSelect } from "@/components/wa/LanguageSelect";
import { getT } from "@/lib/whatsapp-umrah/ui-lang-server";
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
  me: { name: string; role: "Owner" | "Team member"; teamSize: number };
};

/** The 256px sidebar from the design: agency, live status, nav, replies meter, team row. */
export async function Sidebar({ base, agencyName, status, phone, needsYou, unanswered, usage, team, me }: SidebarProps) {
  const t = await getT();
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

      <Glass className="mx-1 mb-4 mt-[18px] flex flex-wrap items-center gap-x-[10px] gap-y-1 rounded-[14px] px-3 py-[11px]">
        <span className="size-2 shrink-0 rounded-[4px]" style={{ background: status.color, boxShadow: `0 0 10px ${status.color}` }} />
        <div className="flex-1 whitespace-nowrap text-[13.5px]">{t(status.text, { agent: "Zeen" })}</div>
        {/* A real number is long: it drops to its own line instead of cutting the status off. */}
        {phone && <span className="whitespace-nowrap font-mono text-[11px] text-dim">{phone}</span>}
      </Glass>

      <ShellNav base={base} needsYou={needsYou} unanswered={unanswered} />

      <div className="mt-auto">
        <Glass className="rounded-2xl p-[14px]">
          <MonoLabel className="text-[10.5px]!">{t("AI replies · this month")}</MonoLabel>
          <div className="mt-2 text-[18px] font-semibold">
            {usage.used.toLocaleString("en-GB")} <span className="text-[14px] font-normal text-dim">/ {usage.cap.toLocaleString("en-GB")}</span>
          </div>
          <div className="mt-[10px] h-[5px] overflow-hidden rounded-[3px] bg-[rgba(255,255,255,0.08)]" role="progressbar" aria-label={t("AI replies · this month")} aria-valuemin={0} aria-valuemax={usage.cap} aria-valuenow={usage.used}>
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
            <div className="text-[12px] text-dim">{me.teamSize > 1 ? t("{who} · {n} on team", { who: t(me.role), n: me.teamSize }) : t(me.role)}</div>
          </div>
        </div>
        <LanguageSelect />
      </div>
    </aside>
  );
}
