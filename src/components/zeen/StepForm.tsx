"use client";

import { useState, type ReactNode } from "react";
import { FOCUS, GlassButton, PrimaryButton } from "./buttons";
import { ZIcon } from "./icons";
import { Card } from "./surfaces";
import { cx, nextLabel, roveIndex, stepDotState, stepLineComplete, stepNumber, stepOf, type StepDef } from "./logic";
import { useT } from "@/components/wa/i18n";

export type { StepDef };

/** Step state for a form. Any step can be opened at any time (the design never locks a step), and nothing here blocks publishing. */
export function useStepForm(steps: StepDef[], initial = 0) {
  const [current, setCurrent] = useState(Math.min(Math.max(initial, 0), steps.length - 1));
  const go = (i: number) => setCurrent(Math.min(Math.max(i, 0), steps.length - 1));
  return { current, go, back: () => go(current - 1), next: () => go(current + 1), isFirst: current === 0, isLast: current === steps.length - 1 };
}

const DOT: Record<"current" | "done" | "todo", string> = {
  current: "bg-cyan text-void shadow-[0_0_16px_rgba(92,200,255,0.5)]",
  done: "bg-mint text-void",
  todo: "border-[1.5px] border-[rgba(255,255,255,0.22)] text-mist",
};
const LABEL: Record<"current" | "done" | "todo", string> = { current: "text-frost", done: "text-soft", todo: "text-dim" };

/** The clickable bar across the top of a step form: current step cyan, completed steps a mint tick, the rest numbered. */
export function StepBar({ steps, current, onSelect, idBase }: { steps: StepDef[]; current: number; onSelect: (i: number) => void; idBase: string }) {
  const t = useT();
  return (
    <div role="tablist" aria-label={t("Steps")} className="flex items-center border-b border-[rgba(255,255,255,0.07)] px-[22px] py-4">
      {steps.map((s, i) => {
        const state = stepDotState(steps, i, current);
        return (
          <div key={s.id} className="contents">
            <button type="button" role="tab" id={`${idBase}-step-${s.id}`} aria-selected={i === current} aria-controls={`${idBase}-panel`} tabIndex={i === current ? 0 : -1} onClick={() => onSelect(i)} onKeyDown={(e) => { const to = roveIndex(e.key, current, steps.length); if (to === null) return; e.preventDefault(); onSelect(to); e.currentTarget.closest("[role=tablist]")?.querySelectorAll<HTMLElement>("[role=tab]")[to]?.focus(); }} className={cx("flex cursor-pointer items-center gap-2 whitespace-nowrap px-0.5 py-1.5", FOCUS)}>
              <span className={cx("box-border flex size-[26px] shrink-0 items-center justify-center rounded-[13px] font-mono text-[11.5px] font-semibold", DOT[state])}>{state === "done" ? <ZIcon name="check" size={13} strokeWidth={2.8} /> : stepNumber(i)}</span>
              <span className={cx("text-[13.5px]", LABEL[state])}>{t(s.title)}</span>
            </button>
            {i < steps.length - 1 && <span aria-hidden="true" className={cx("mx-2 h-[1.5px] min-w-2 flex-1", stepLineComplete(steps, i) ? "bg-[rgba(61,220,151,0.5)]" : "bg-[rgba(255,255,255,0.10)]")} />}
          </div>
        );
      })}
    </div>
  );
}

/** A step's heading block: title, one line under it, and an optional slot on the right (for a pill or counter). */
export function StepSection({ title, description, aside, children }: { title: string; description?: string; aside?: ReactNode; children?: ReactNode }) {
  const t = useT();
  return (
    <section className="px-[26px] py-6">
      <div className="mb-1 flex items-start gap-[14px]">
        <div className="flex-1">
          <h2 className="m-0 text-[19px] font-semibold">{t(title)}</h2>
          {description && <div className="mt-1 text-[13.5px] text-mist">{description}</div>}
        </div>
        {aside}
      </div>
      {children}
    </section>
  );
}

/** The whole step form card: the bar, the current step's content, and the footer (Back, "Step n of N", Next or the final action).
    Publishing from any step is the page header's job, so the final action here is only a convenience on the last step. */
export function StepForm({ steps, current, onStepChange, idBase, finalLabel, onFinal, finalBusy = false, minHeightClass = "min-h-[700px]", children }: { steps: StepDef[]; current: number; onStepChange: (i: number) => void; idBase: string; finalLabel: string; onFinal: () => void; finalBusy?: boolean; minHeightClass?: string; children: ReactNode }) {
  const t = useT();
  const isFirst = current === 0;
  const isLast = current === steps.length - 1;
  return (
    <Card className={cx("flex min-w-0 flex-col", minHeightClass)}>
      <StepBar steps={steps} current={current} onSelect={onStepChange} idBase={idBase} />
      <div role="tabpanel" id={`${idBase}-panel`} aria-labelledby={`${idBase}-step-${steps[current]!.id}`} className="flex-1">
        {children}
      </div>
      <div className="flex items-center gap-3 border-t border-[rgba(255,255,255,0.07)] px-[22px] py-[14px]">
        {!isFirst && (
          <GlassButton onClick={() => onStepChange(current - 1)}>
            <ZIcon name="arrow" size={15} strokeWidth={2} className="rotate-180 text-soft" />
            {t("Back")}
          </GlassButton>
        )}
        <span className="flex-1 text-center font-mono text-[12px] text-dim">{stepOf(current, steps.length)}</span>
        {!isLast && (
          <GlassButton className="text-frost!" onClick={() => onStepChange(current + 1)}>
            {nextLabel(steps, current)}
            <ZIcon name="arrow" size={15} strokeWidth={2} />
          </GlassButton>
        )}
        {isLast && (
          <PrimaryButton onClick={onFinal} disabled={finalBusy}>
            <ZIcon name="check" size={16} strokeWidth={2.4} />
            {finalLabel}
          </PrimaryButton>
        )}
      </div>
    </Card>
  );
}
