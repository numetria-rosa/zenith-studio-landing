"use client";

import { useState, type ReactNode } from "react";
import { ConfirmDialog } from "@/components/wa/ConfirmDialog";
import { useT } from "@/components/wa/i18n";
import { FOCUS, GhostButton } from "../buttons";
import { Input } from "../inputs";
import { cx } from "../logic";
import { ZIcon } from "../icons";

/** The customer's grey bubble and Zeen's mint bubble, as the previews show a chat. */
export function ChatPreview({ question, children, size = "md", caption }: { question: string; children: ReactNode; size?: "sm" | "md"; caption?: ReactNode }) {
  const text = size === "md" ? "text-[14px]" : "text-[13.5px]";
  return (
    <>
      <div className={cx("max-w-[80%] rounded-[14px_14px_14px_4px] bg-[#161821] px-[13px] py-[10px]", text)}>{question}</div>
      <div className={cx("ml-auto mt-2 max-w-[90%] whitespace-pre-line rounded-[14px_14px_4px_14px] border border-[rgba(61,220,151,0.3)] bg-[rgba(61,220,151,0.10)] px-[13px] py-[11px] leading-[1.55]", text)}>{children}</div>
      {caption && <div className="mt-2 flex items-center justify-end gap-[6px] font-mono text-[11px] text-dim">{caption}</div>}
    </>
  );
}

/** The "Customers also ask it as" pills: each can be removed, and "+ Add wording" opens a small field. `tall` is the 34px pill of the full form (32px in the tab). */
export function WordingPills({ items, onChange, tall = false }: { items: string[]; onChange: (next: string[]) => void; tall?: boolean }) {
  const t = useT();
  const [adding, setAdding] = useState(false);
  const [text, setText] = useState("");
  const add = () => {
    const w = text.trim();
    if (w && !items.includes(w)) onChange([...items, w]);
    setText("");
    setAdding(false);
  };
  const pill = cx("box-content inline-flex items-center gap-[6px] rounded-full px-[10px] text-[13px]", tall ? "h-[34px] text-[13.5px]" : "h-8");
  return (
    <div className="flex flex-wrap items-center gap-[6px]">
      {items.map((a) => (
        <span key={a} className={cx(pill, "border border-[rgba(255,255,255,0.14)] bg-[rgba(255,255,255,0.05)] text-soft")}>
          &ldquo;{a}&rdquo;
          <button type="button" aria-label={t("Remove {item}", { item: a })} onClick={() => onChange(items.filter((x) => x !== a))} className={cx("cursor-pointer text-dim hover:text-frost", FOCUS)}>
            <ZIcon name="x" size={12} strokeWidth={2.4} />
          </button>
        </span>
      ))}
      {items.length === 0 && !adding && <span className="self-center text-[13px] text-dim">{t("None yet.")}</span>}
      {adding ? (
        <Input autoFocus aria-label={t("Another way to ask it")} value={text} onChange={(e) => setText(e.target.value)} onBlur={add} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); add(); } if (e.key === "Escape") { setText(""); setAdding(false); } }} className="h-8! w-[240px] rounded-full! px-3! text-[13px]!" placeholder={t("e.g. Monthly payments?")} />
      ) : (
        <button type="button" onClick={() => setAdding(true)} className={cx(pill, "cursor-pointer border border-dashed border-[rgba(255,255,255,0.2)] text-cyan-text", FOCUS)}>
          {t("+ Add wording")}
        </button>
      )}
    </div>
  );
}

/** A quiet red "Remove" button that asks first. `onConfirm` runs the delete. */
export function ConfirmRemove({ label, title, description, onConfirm, className }: { label?: string; title: string; description: string; onConfirm: () => Promise<void> | void; className?: string }) {
  const t = useT();
  label ??= t("Remove");
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  return (
    <ConfirmDialog
      open={open}
      onOpenChange={setOpen}
      title={title}
      description={description}
      confirmLabel={label}
      pending={pending}
      onConfirm={async () => {
        setPending(true);
        try {
          await onConfirm();
        } finally {
          setPending(false);
          setOpen(false);
        }
      }}
      trigger={
        <GhostButton className={cx("text-ember-text!", className)}>
          <ZIcon name="trash" size={14} />
          {label}
        </GhostButton>
      }
    />
  );
}
