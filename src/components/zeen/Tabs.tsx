"use client";

import { useId, type ReactNode } from "react";
import { FOCUS } from "./buttons";
import { cx, roveIndex } from "./logic";
import { useTr } from "@/components/wa/i18n";

export type TabDef = { id: string; label: ReactNode; icon?: ReactNode; count?: number | string; /** Show the count as an amber badge (something needs attention) instead of plain grey. Hidden when the count is 0. */ alert?: boolean };

/** The Knowledge base tab bar: one glass pill group, the active tab lifted. Arrow keys move between tabs. Pair each panel with `<TabPanel>`. */
export function Tabs({ tabs, value, onChange, "aria-label": ariaLabel, idBase, className }: { tabs: TabDef[]; value: string; onChange: (id: string) => void; "aria-label": string; idBase: string; className?: string }) {
  const tr = useTr();
  const index = Math.max(0, tabs.findIndex((t) => t.id === value));
  return (
    <div role="tablist" aria-label={ariaLabel} className={cx("inline-flex flex-wrap gap-1 rounded-[14px] border border-[rgba(255,255,255,0.08)] bg-[rgba(255,255,255,0.03)] p-1", className)}>
      {tabs.map((t) => {
        const on = t.id === value;
        return (
          <button
            key={t.id}
            type="button"
            role="tab"
            id={`${idBase}-tab-${t.id}`}
            aria-selected={on}
            aria-controls={`${idBase}-panel-${t.id}`}
            tabIndex={on ? 0 : -1}
            onClick={() => onChange(t.id)}
            onKeyDown={(e) => {
              const to = roveIndex(e.key, index, tabs.length);
              if (to === null) return;
              e.preventDefault();
              onChange(tabs[to]!.id);
              (e.currentTarget.parentElement?.children[to] as HTMLElement | undefined)?.focus();
            }}
            className={cx("inline-flex h-[38px] cursor-pointer items-center gap-2 rounded-[10px] px-[14px] text-[14px]", on ? "bg-[rgba(255,255,255,0.09)] text-frost shadow-[inset_0_0_0_1px_rgba(255,255,255,0.14)]" : "text-mist", FOCUS)}
          >
            {t.icon}
            {tr(t.label)}
            {t.count !== undefined && (t.alert ? Number(t.count) > 0 && <span className="rounded-[8px] bg-amber px-[7px] py-px font-mono text-[11.5px] text-void">{t.count}</span> : <span className="font-mono text-[11.5px] text-dim">{t.count}</span>)}
          </button>
        );
      })}
    </div>
  );
}

/** The panel for one tab; only the selected tab's content should be rendered by the caller. */
export function TabPanel({ idBase, id, children, className }: { idBase: string; id: string; children: ReactNode; className?: string }) {
  return (
    <div role="tabpanel" id={`${idBase}-panel-${id}`} aria-labelledby={`${idBase}-tab-${id}`} tabIndex={0} className={cx("outline-none", FOCUS, className)}>
      {children}
    </div>
  );
}

/** A stable id base for a tab group. */
export function useTabsId() {
  return useId().replace(/:/g, "");
}
