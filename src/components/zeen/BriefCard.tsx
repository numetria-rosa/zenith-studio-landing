"use client";

import { useT } from "@/components/wa/i18n";
import { cx } from "./logic";
import { MonoLabel, Pill } from "./surfaces";

/** What a customer wants in a trip planned from scratch, as the advisor reads it. The values are the customer's; "Check" is in amber. */
export function BriefCard({ lines, unfinished = false, className }: { lines: [string, string][]; unfinished?: boolean; className?: string }) {
  const t = useT();
  return (
    <div className={cx("rounded-[14px] border border-[rgba(199,176,255,0.30)] bg-[rgba(199,176,255,0.06)] p-[14px] text-left", className)}>
      <div className="mb-1 flex items-center justify-between gap-2">
        <MonoLabel className="text-[10.5px]!">{t("Custom trip brief")}</MonoLabel>
        {unfinished && <Pill color="#FFD27A">{t("Still asking")}</Pill>}
      </div>
      <dl className="m-0">
        {lines.map(([label, value]) => (
          <div key={label} className="flex justify-between gap-3 border-t border-[rgba(255,255,255,0.06)] py-[7px] text-[13px] leading-[1.45] first:border-t-0">
            <dt className="shrink-0 text-mist">{t(label)}</dt>
            <dd className={cx("m-0 min-w-0 break-words text-right", label === "Check" && "text-amber")}>{value}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
