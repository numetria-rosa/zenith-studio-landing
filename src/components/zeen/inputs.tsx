"use client";

import { useId, type ComponentPropsWithoutRef, type ReactNode } from "react";
import { FOCUS } from "./buttons";
import { Hint, Label } from "./surfaces";
import { cx, roveIndex, stepValue } from "./logic";
import { useTr } from "@/components/wa/i18n";

/** `.in`: 46px field, 14px radius, cyan focus border and glow. Shared by the input, textarea and select trigger. */
export const INPUT_CLASS =
  "box-border w-full h-[46px] rounded-[14px] border border-[rgba(255,255,255,0.12)] bg-[rgba(255,255,255,0.04)] px-[14px] font-[inherit] text-[15px] text-frost outline-none placeholder:text-dim focus:border-[rgba(92,200,255,0.6)] focus:shadow-[0_0_0_3px_rgba(92,200,255,0.15)] disabled:cursor-not-allowed disabled:opacity-50";

export function Input({ className, ...props }: ComponentPropsWithoutRef<"input">) {
  return <input className={cx(INPUT_CLASS, className)} {...props} />;
}

export function Textarea({ className, rows = 3, ...props }: ComponentPropsWithoutRef<"textarea">) {
  return <textarea rows={rows} className={cx(INPUT_CLASS, "h-auto! resize-y py-3 leading-[1.55]", className)} {...props} />;
}

/** A money field: the currency symbol sits inside the field (the design sets the number in the sans font). `size="lg"` is the big group-price field. */
export function MoneyInput({ symbol = "£", size = "md", className, ...props }: { symbol?: string; size?: "md" | "lg" } & Omit<ComponentPropsWithoutRef<"input">, "size">) {
  const lg = size === "lg";
  return (
    <div className="relative">
      <span className={cx("absolute text-mist", lg ? "left-4 top-[17px] text-[20px]" : "left-[14px] top-[13px]")} aria-hidden="true">
        {symbol}
      </span>
      <Input inputMode="decimal" className={cx(lg ? "h-[62px]! text-[26px]! text-mint-text!" : "", symbol.length > 1 ? (lg ? "pl-[68px]!" : "pl-[52px]!") : lg ? "pl-9!" : "pl-[30px]!", className)} {...props} />
    </div>
  );
}

/** A label, the control and optional help text, wired together with a generated id. The control is passed a function so it can take the id. */
export function Field({ label, hint, className, children }: { label: ReactNode; hint?: ReactNode; className?: string; children: (id: string) => ReactNode }) {
  const id = useId();
  return (
    <div className={className}>
      <Label htmlFor={id}>{label}</Label>
      {children(id)}
      {hint && <Hint>{hint}</Hint>}
    </div>
  );
}

/** `.tg`: a real switch. `box="content"` is the 46x28 version the step forms use (the design sizes those two pixels bigger than Settings). */
export function Toggle({ checked, onChange, box = "border", className, ...props }: { checked: boolean; onChange: (next: boolean) => void; box?: "border" | "content" } & Omit<ComponentPropsWithoutRef<"button">, "onChange" | "role" | "aria-checked">) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      data-on={checked}
      onClick={() => onChange(!checked)}
      className={cx("group relative h-[26px] w-[44px] shrink-0 cursor-pointer rounded-[13px] border border-[rgba(255,255,255,0.16)] bg-[rgba(255,255,255,0.06)] p-0 data-[on=true]:border-[rgba(61,220,151,0.6)] data-[on=true]:bg-[rgba(61,220,151,0.30)] disabled:cursor-not-allowed disabled:opacity-50", box === "content" && "box-content", FOCUS, className)}
      {...props}
    >
      <span className="absolute left-[3px] top-[3px] size-[18px] rounded-[9px] bg-dim transition-[left] duration-150 group-data-[on=true]:left-[21px] group-data-[on=true]:bg-mint-text" />
    </button>
  );
}

/** The switch with its title and a grey line under it, as the forms lay it out. */
export function ToggleRow({ title, description, checked, onChange, box, side = "left" }: { title: ReactNode; description?: ReactNode; checked: boolean; onChange: (next: boolean) => void; box?: "border" | "content"; side?: "left" | "right" }) {
  const id = useId();
  const toggle = <Toggle checked={checked} onChange={onChange} box={box} aria-labelledby={id} />;
  return (
    <div className="flex items-center gap-[14px] py-3">
      {side === "left" && toggle}
      <div className="flex-1">
        <div id={id} className="text-[14.5px]">
          {title}
        </div>
        {description && <div className="mt-0.5 text-[12.5px] text-dim">{description}</div>}
      </div>
      {side === "right" && toggle}
    </div>
  );
}

/** A small group of choices in one pill (for example "Any date in the window" or "Specific dates"). One is always selected. */
export function Segmented<T extends string>({ options, value, onChange, "aria-label": ariaLabel, className }: { options: { value: T; label: ReactNode }[]; value: T; onChange: (next: T) => void; "aria-label": string; className?: string }) {
  const tr = useTr();
  const index = Math.max(0, options.findIndex((o) => o.value === value));
  return (
    <div role="radiogroup" aria-label={ariaLabel} className={cx("flex w-fit gap-[6px] rounded-[12px] border border-[rgba(255,255,255,0.08)] bg-[rgba(255,255,255,0.03)] p-1", className)}>
      {options.map((o, i) => {
        const on = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={on}
            tabIndex={on ? 0 : -1}
            onClick={() => onChange(o.value)}
            onKeyDown={(e) => {
              const to = roveIndex(e.key, index, options.length);
              if (to === null) return;
              e.preventDefault();
              onChange(options[to]!.value);
              (e.currentTarget.parentElement?.children[to] as HTMLElement | undefined)?.focus();
            }}
            className={cx("cursor-pointer rounded-[9px] px-[14px] py-2 text-[13.5px]", on ? "bg-[rgba(255,255,255,0.09)] text-frost" : "text-mist", FOCUS)}
            data-index={i}
          >
            {tr(o.label)}
          </button>
        );
      })}
    </div>
  );
}

/** A quantity stepper, for example adults, children, infants. It never goes outside min and max. */
export function Stepper({ value, onChange, min = 0, max, label, className }: { value: number; onChange: (next: number) => void; min?: number; max?: number; label: string; className?: string }) {
  const atMin = value <= min;
  const atMax = max !== undefined && value >= max;
  const btn = "w-[34px] cursor-pointer text-center text-[17px] text-soft disabled:cursor-not-allowed disabled:opacity-35";
  return (
    <div role="group" aria-label={label} className={cx("inline-flex items-center rounded-[12px] border border-[rgba(255,255,255,0.12)] bg-[rgba(255,255,255,0.04)]", className)}>
      <button type="button" aria-label={`Fewer ${label}`} disabled={atMin} onClick={() => onChange(stepValue(value, -1, min, max))} className={cx(btn, "rounded-l-[11px]", FOCUS)}>
        −
      </button>
      <span className="min-w-[28px] text-center font-mono leading-9" aria-live="polite">
        {value}
      </span>
      <button type="button" aria-label={`More ${label}`} disabled={atMax} onClick={() => onChange(stepValue(value, 1, min, max))} className={cx(btn, "rounded-r-[11px]", FOCUS)}>
        +
      </button>
    </div>
  );
}
