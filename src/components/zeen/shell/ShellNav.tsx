"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { FOCUS } from "../buttons";
import { ZIcon, type ZIconName } from "../icons";
import { useT } from "@/components/wa/i18n";
import { cx } from "../logic";

const NAV: { href: string; label: string; icon: ZIconName }[] = [
  { href: "", label: "Overview", icon: "today" },
  { href: "/inbox", label: "Inbox", icon: "inbox" },
  { href: "/leads", label: "Leads", icon: "leads" },
  { href: "/kb", label: "Knowledge base", icon: "book" },
  { href: "/simulator", label: "Simulator", icon: "chat" },
  { href: "/analytics", label: "Analytics", icon: "activity" },
  { href: "/settings", label: "Settings", icon: "settings" },
];

const ITEM = "flex h-[42px] items-center gap-3 rounded-xl px-3 text-[14.5px] text-mist no-underline";
const BADGE = "box-border flex h-[22px] min-w-[22px] items-center justify-center rounded-[11px] px-[6px] font-mono text-[11.5px] font-semibold";

/** The sidebar links. Inbox shows the amber "needs you" count and Knowledge base the unanswered count; a zero count shows no badge. */
export function ShellNav({ base, needsYou, unanswered }: { base: string; needsYou: number; unanswered: number }) {
  const t = useT();
  const pathname = usePathname();
  return (
    <>
      <nav aria-label={t("Zeen")} className="flex flex-col gap-[3px]">
        {NAV.map((item) => {
          const href = `${base}${item.href}`;
          const active = item.href === "" ? pathname === base : pathname === href || pathname.startsWith(`${href}/`);
          const count = item.href === "/inbox" ? needsYou : item.href === "/kb" ? unanswered : 0;
          return (
            <Link key={item.href} href={href} aria-current={active ? "page" : undefined} className={cx(ITEM, FOCUS, active && "bg-[rgba(92,200,255,0.10)] text-frost! shadow-[inset_0_0_0_1px_rgba(92,200,255,0.30)]")}>
              <ZIcon name={item.icon} size={18} />
              <span className="flex-1">{t(item.label)}</span>
              {count > 0 && (
                <span aria-label={item.href === "/inbox" ? t("{n} need you", { n: count }) : t("{n} unanswered", { n: count })} className={cx(BADGE, item.href === "/inbox" ? "bg-amber text-void" : "bg-[rgba(255,255,255,0.10)] text-soft")}>
                  {count}
                </span>
              )}
            </Link>
          );
        })}
      </nav>
      <div className="mx-2 my-[14px] h-px bg-[rgba(255,255,255,0.07)]" />
      <Link href="/my-services" className={cx(ITEM, FOCUS, "mb-6")}>
        <ZIcon name="grid" size={18} />
        {t("All my services")}
      </Link>
    </>
  );
}
