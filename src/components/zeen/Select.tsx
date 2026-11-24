"use client";

import { useRef, useState, type ReactNode } from "react";
import { FOCUS } from "./buttons";
import { ZIcon } from "./icons";
import { INPUT_CLASS } from "./inputs";
import { cx, roveIndex } from "./logic";
import { Popover, PopoverContent, PopoverItem, PopoverTrigger } from "./Popover";

export type SelectOption<T extends string> = { value: T; label: ReactNode; hint?: ReactNode };

/** The design's field-style dropdown (`button.in` with a chevron). Built on the popover; arrows move, Enter chooses, Escape closes. */
export function Select<T extends string>({ id, value, onChange, options, placeholder = "Choose", className, "aria-label": ariaLabel, ...rest }: { id?: string; value: T | null; onChange: (next: T) => void; options: SelectOption<T>[]; placeholder?: string; className?: string; "aria-label"?: string; "data-zt"?: string }) {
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
        <button type="button" id={id} aria-label={ariaLabel} aria-haspopup="listbox" aria-expanded={open} {...rest} className={cx(INPUT_CLASS, "flex cursor-pointer items-center justify-between text-left", FOCUS, className)}>
          <span className={cx("truncate", !selected && "text-dim")}>{selected ? selected.label : placeholder}</span>
          <ZIcon name="chevronDown" size={15} className="shrink-0 text-mist" />
        </button>
      </PopoverTrigger>
      <PopoverContent
        className="max-h-[300px] w-[var(--radix-popover-trigger-width)] overflow-y-auto"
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
              <span className="min-w-0 truncate">{o.label}</span>
              {o.value === value ? <ZIcon name="check" size={14} strokeWidth={2.4} className="shrink-0 text-mint-text" /> : o.hint ? <span className="shrink-0 font-mono text-[11.5px] text-dim">{o.hint}</span> : null}
            </PopoverItem>
          ))}
        </div>
      </PopoverContent>
    </Popover>
  );
}
