"use client";

import { useRef, useState, type ReactNode } from "react";
import { FOCUS } from "./buttons";
import { ZIcon } from "./icons";
import { INPUT_CLASS } from "./inputs";
import { cx, roveIndex } from "./logic";
import { Popover, PopoverContent, PopoverItem, PopoverTrigger } from "./Popover";
import { useTr } from "@/components/wa/i18n";

export type SelectOption<T extends string> = { value: T; label: ReactNode; hint?: ReactNode };

/** The design's field-style dropdown (`button.in` with a chevron). Built on the popover; arrows move, Enter chooses, Escape closes. */
export function Select<T extends string>({ id, value, onChange, options, placeholder = "Choose", variant = "field", className, "aria-label": ariaLabel, ...rest }: { id?: string; value: T | null; onChange: (next: T) => void; options: SelectOption<T>[]; placeholder?: string; /** "field" is the form dropdown; "pill" is the small glass filter button that is only as wide as its text. */ variant?: "field" | "pill"; className?: string; "aria-label"?: string; "data-zt"?: string }) {
  const tr = useTr();
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const list = useRef<HTMLDivElement>(null);
  const selected = options.find((o) => o.value === value);

  function pick(i: number) {
    const o = options[i];
    if (!o) return;
    onChange(o.value);
    setOpen(false);
  }

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) setActive(Math.max(0, options.findIndex((o) => o.value === value)));
      }}
    >
      <PopoverTrigger asChild>
        <button type="button" id={id} aria-label={ariaLabel} aria-haspopup="listbox" aria-expanded={open} {...rest} className={cx(variant === "pill" ? "inline-flex h-10 cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-full border border-[rgba(255,255,255,0.12)] bg-[rgba(255,255,255,0.035)] px-4 text-[13.5px] text-soft" : cx(INPUT_CLASS, "flex cursor-pointer items-center justify-between text-left"), FOCUS, className)}>
          <span className={cx("truncate", !selected && "text-dim")}>{selected ? tr(selected.label) : tr(placeholder)}</span>
          <ZIcon name="chevronDown" size={variant === "pill" ? 14 : 15} className="shrink-0 text-mist" />
        </button>
      </PopoverTrigger>
      <PopoverContent
        className={cx("max-h-[300px] overflow-y-auto", variant === "pill" ? "w-max min-w-[180px] max-w-[320px]" : "w-[var(--radix-popover-trigger-width)]")}
        onOpenAutoFocus={(e) => {
          e.preventDefault();
          list.current?.focus();
        }}
      >
        <div
          ref={list}
          role="listbox"
          tabIndex={0}
          aria-label={ariaLabel}
          className="outline-none"
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              pick(active);
              return;
            }
            const to = roveIndex(e.key, active, options.length);
            if (to !== null) {
              e.preventDefault();
              setActive(to);
            }
          }}
        >
          {options.map((o, i) => (
            <PopoverItem key={o.value} role="option" aria-selected={o.value === value} active={i === active} onMouseEnter={() => setActive(i)} onClick={() => pick(i)} tabIndex={-1}>
              <span className="min-w-0 truncate">{tr(o.label)}</span>
              {o.value === value ? <ZIcon name="check" size={14} strokeWidth={2.4} className="shrink-0 text-mint-text" /> : o.hint ? <span className="shrink-0 font-mono text-[11.5px] text-dim">{o.hint}</span> : null}
            </PopoverItem>
          ))}
        </div>
      </PopoverContent>
    </Popover>
  );
}
