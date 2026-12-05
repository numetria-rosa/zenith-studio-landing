"use client";

import { useRef, useState, type ChangeEvent, type ComponentPropsWithoutRef, type ReactNode } from "react";
import { FOCUS, GhostButton, IconButton } from "./buttons";
import { ZIcon } from "./icons";
import { Input } from "./inputs";
import { cx } from "./logic";
import { MonoLabel } from "./surfaces";
import { useT } from "@/components/wa/i18n";
import { useTr } from "@/components/wa/i18n";

/* Building blocks for the knowledge-base editors: pick chips, the editable table rows, an input that keeps what you are typing,
   and the cover-image drop zone. Sizes and colours are copied from the Add trip source. */

/** A multi-choice pill (trip type, departure airport): cyan with a tick when chosen. A span with a fixed height plus a border in the design, so content-box (38px). */
export function PickChip({ label, on, onClick }: { label: string; on: boolean; onClick: () => void }) {
  const tr = useTr();
  return (
    <button type="button" aria-pressed={on} onClick={onClick} className={cx("box-content inline-flex h-9 cursor-pointer items-center gap-[7px] rounded-full border px-[14px] text-[13.5px]", on ? "border-[#5CC8FF88] bg-[#5CC8FF1A] text-frost" : "border-[rgba(255,255,255,0.12)] bg-[rgba(255,255,255,0.03)] text-mist", FOCUS)}>
      {on && <ZIcon name="check" size={14} strokeWidth={2.4} className="text-cyan" />}
      {tr(label)}
    </button>
  );
}

/** The "+ Add your own" / "+ Add" dashed chip. */
export function AddChip({ children, onClick, size = "md" }: { children: ReactNode; onClick: () => void; size?: "sm" | "md" }) {
  return (
    <button type="button" onClick={onClick} className={cx("inline-flex cursor-pointer items-center rounded-full border border-dashed border-[rgba(255,255,255,0.2)] text-cyan-text", size === "md" ? "h-10 px-[14px] text-[14px]" : "box-content h-[30px] px-[10px] text-[13px]", FOCUS)}>
      {children}
    </button>
  );
}

/* ---------- editable table ---------- */

/** The header and rows of an editable table. `cols` is a full Tailwind grid-cols class (so it is in the source for the compiler). */
export function RowTable({ cols, heads, children, addLabel, onAdd, className }: { cols: string; heads: string[]; children: ReactNode; addLabel: string; onAdd: () => void; className?: string }) {
  const tr = useTr();
  return (
    <div className={className}>
      <div className={cx("grid items-center gap-[10px] pb-2", cols)}>
        {heads.map((h, i) => (
          <MonoLabel key={i} className="text-[10px]!">
            {tr(h)}
          </MonoLabel>
        ))}
      </div>
      {children}
      <GhostButton onClick={onAdd} className="ml-[-10px] mt-2">
        <ZIcon name="plus" size={15} />
        {tr(addLabel)}
      </GhostButton>
    </div>
  );
}

export function RowItem({ cols, children, onRemove, removeLabel }: { cols: string; children: ReactNode; onRemove: () => void; removeLabel: string }) {
  return (
    <div className={cx("grid items-center gap-[10px] border-t border-[rgba(255,255,255,0.06)] py-2", cols)}>
      {children}
      <IconButton aria-label={removeLabel} onClick={onRemove}>
        <ZIcon name="x" size={14} />
      </IconButton>
    </div>
  );
}

/** A 40px input for a table cell. `tone` is the cell's text colour in the design (green for prices, amber for supplements). The design's "mono" cells render in the sans font (its `.in` rule overrides `.mono`), so they do here too. */
export function CellInput({ tone = "frost", className, ...props }: { tone?: "frost" | "mint" | "amber" } & ComponentPropsWithoutRef<"input">) {
  return <Input className={cx("h-10! text-[14px]!", tone === "mint" ? "text-mint-text!" : tone === "amber" ? "text-amber!" : "text-frost!", className)} {...props} />;
}

/** A text field that shows a formatted value (£1,090, 4 ★, Included) but lets you type freely: it keeps your text while the field has focus,
    passes up whatever it can read after every keystroke, and shows the tidy version again when you leave. */
export function ParsedInput<T>({ value, format, parse, onValue, children }: { value: T; format: (v: T) => string; parse: (text: string) => T; onValue: (v: T) => void; children: (p: { value: string; onChange: (e: ChangeEvent<HTMLInputElement>) => void; onBlur: () => void }) => ReactNode }) {
  const [draft, setDraft] = useState<string | null>(null);
  return <>{children({ value: draft ?? format(value), onChange: (e) => { setDraft(e.target.value); onValue(parse(e.target.value)); }, onBlur: () => setDraft(null) })}</>;
}

/* ---------- cover image ---------- */

const MAX_SIDE = 480;

/** Shrinks a picture to a small JPEG data URL (at most 480px on the long side) so it can be stored with the trip. */
async function shrink(file: File): Promise<string | null> {
  if (!/^image\/(jpeg|png|webp)$/.test(file.type)) return null;
  const bitmap = await createImageBitmap(file);
  const k = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * k);
  canvas.height = Math.round(bitmap.height * k);
  canvas.getContext("2d")?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  for (const q of [0.8, 0.65, 0.5]) {
    const url = canvas.toDataURL("image/jpeg", q);
    if (url.length <= 80_000) return url;
  }
  return null;
}

/** The dashed "Drop a photo or browse" zone. Shows the picture once chosen, with a way to remove it. */
export function UploadZone({ value, onChange, label = "Cover image" }: { value: string | null; onChange: (dataUrl: string | null) => void; label?: string }) {
  const t = useT();
  const input = useRef<HTMLInputElement>(null);
  const [error, setError] = useState("");
  const [over, setOver] = useState(false);
  async function take(file: File | undefined) {
    if (!file) return;
    setError("");
    try {
      const url = await shrink(file);
      if (url) onChange(url);
      else setError("Use a JPEG, PNG or WebP picture.");
    } catch {
      setError("That picture could not be read.");
    }
  }
  return (
    <div>
      <div
        onDragOver={(e) => { e.preventDefault(); setOver(true); }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => { e.preventDefault(); setOver(false); void take(e.dataTransfer.files[0]); }}
        className={cx("flex items-center gap-[14px] rounded-2xl border border-dashed p-4", over ? "border-[rgba(92,200,255,0.6)]" : "border-[rgba(255,255,255,0.18)]")}
      >
        {value ? (
          // eslint-disable-next-line @next/next/no-img-element -- a small data URL stored with the trip, shown in the dashboard only
          <img src={value} alt={`${label} preview`} className="size-12 shrink-0 rounded-[10px] object-cover" />
        ) : (
          <ZIcon name="upload" size={20} className="shrink-0 text-mist" />
        )}
        <span className="flex-1 text-[13.5px] text-mist">
          {t("Drop a photo or")}{" "}
          <button type="button" onClick={() => input.current?.click()} className={cx("cursor-pointer text-cyan-text", FOCUS)}>
            {t("browse")}
          </button>
          {t(". Used in the dashboard only.")}
        </span>
        {value && (
          <GhostButton onClick={() => onChange(null)}>
            <ZIcon name="x" size={14} />
            {t("Remove")}
          </GhostButton>
        )}
        <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" aria-label={label} className="sr-only" onChange={(e) => { void take(e.target.files?.[0]); e.target.value = ""; }} />
      </div>
      {error && <div role="alert" className="mt-2 text-[13px] text-ember-text">{error}</div>}
    </div>
  );
}

