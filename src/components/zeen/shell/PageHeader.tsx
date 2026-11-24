import type { ReactNode } from "react";

/** The page header: 38px title, a grey line under it and the page's actions on the right. */
export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mb-7 flex items-end gap-5">
      <div className="min-w-0 flex-1">
        <h1 className="m-0 text-[38px] font-semibold leading-[1.05] tracking-[-0.035em]">{title}</h1>
        {subtitle && <p className="m-0 mt-[10px] text-[15.5px] leading-[1.5] text-mist">{subtitle}</p>}
      </div>
      {actions && <div className="flex items-center gap-[10px]">{actions}</div>}
    </div>
  );
}
