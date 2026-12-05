"use client";

import Link from "next/link";
import { plural as pluralOf } from "@/lib/whatsapp-umrah/plural";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Card, Field, GlassButton, Input, MoneyInput, MonoLabel, PageHeader, Pill, PrimaryButton, Textarea, ZIcon, cx, type ZIconName } from "@/components/zeen";
import { addImportRowAction, discardImportAction, finishImportAction, fixImportRowAction, openImportRowInEditorAction, retryImportRowAction, toggleImportRowAction } from "../../importActions";
import { useT } from "@/components/wa/i18n";

export type ReviewRow = { id: string; rowNumber: number; kind: "trip" | "package" | "faq" | "info"; title: string; summary: string; issues: string[]; include: boolean; added: boolean; /** Added as a draft only because it couldn't be indexed yet. */ waiting: boolean; raw: Record<string, string>; edit: { name: string; nights: string; price: string; answer: string } };

const KIND: Record<ReviewRow["kind"], { label: string; icon: ZIconName; color: string }> = {
  trip: { label: "Trip", icon: "send", color: "#5CC8FF" },
  package: { label: "Package", icon: "people", color: "#C7B0FF" },
  faq: { label: "FAQ", icon: "help", color: "#FFD27A" },
  info: { label: "Info", icon: "doc", color: "#9BDDFF" },
};
const SHOWN = 6;
const waitingText = (t: (k: string, v?: Record<string, string | number>) => string, n: number) => n === 1 ? t("1 item is saved as a draft because the search service couldn't take it just now, so Zeen doesn't use it yet. Wait a minute, then press Try again. After Done, you can still publish it from the knowledge base.") : t("{n} items are saved as drafts because the search service couldn't take them just now, so Zeen doesn't use them yet. Wait a minute, then press Try again. After Done, you can still publish them from the knowledge base.", { n });

const status = (issues: string[]) => (issues.length === 0 ? { text: "Looks good", color: "#3DDC97" } : issues[0] === "Duplicate" ? { text: "Duplicate", color: "#7D8392" } : { text: issues[0]!, color: "#FFD27A" });

export function ImportReview({ agencyId, importId, filename, rows: initial, symbol, skipped, ignored }: { agencyId: string; importId: string; filename: string; rows: ReviewRow[]; symbol: string; skipped: { rowNumber: number; reason: string }[]; ignored: string[] }) {
  const t = useT();
  const router = useRouter();
  const [rows, setRows] = useState(initial);
  const [selId, setSelId] = useState(rows.find((r) => r.issues.length && r.issues[0] !== "Duplicate")?.id ?? rows[0]?.id ?? null);
  const [all, setAll] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [error, setError] = useState("");
  const sel = rows.find((r) => r.id === selId) ?? null;
  const chosen = rows.filter((r) => r.include && !r.added);
  const waiting = rows.filter((r) => r.waiting);
  // Everything ticked has been added: only Done is left. Worked out from the rows, so it is still true after leaving the page.
  // (Closing the import refreshes this page away, so it also gives time to read any warning.)
  const finished = progress === null && chosen.length === 0 && rows.some((r) => r.added);
  const needCheck = rows.filter((r) => r.issues.length > 0 && r.issues[0] !== "Duplicate").length;
  const count = (k: ReviewRow["kind"]) => rows.filter((r) => r.kind === k).length;
  const patchRow = (id: string, p: Partial<ReviewRow>) => setRows((all) => all.map((r) => (r.id === id ? { ...r, ...p } : r)));

  async function addAll() {
    setError("");
    setProgress({ done: 0, total: chosen.length });
    let done = 0;
    const warnings: string[] = []; // rows kept as drafts for a reason the owner has to hear (the plan's limit, for one)
    let busy = 0; // drafts only because they couldn't be indexed: one message, and a Try again button
    // Trips first, so a package can be linked to a trip from the same file.
    for (const r of [...chosen].sort((a, b) => Number(b.kind === "trip") - Number(a.kind === "trip"))) {
      const res = await addImportRowAction(agencyId, importId, r.id);
      if (!res.ok) { setProgress(null); return setError(t("{title}: {reason}. The rows before it were added; fix it or untick it and try again.", { title: r.title, reason: t(res.error ?? "could not be added") })); }
      if (res.retry) busy++;
      else if (res.warning) warnings.push(res.warning);
      patchRow(r.id, { added: true, waiting: !!res.retry });
      setProgress({ done: ++done, total: chosen.length });
    }
    if (warnings.length || busy) {
      setProgress(null);
      return setError([warnings.length ? `${warnings.length === 1 ? t("1 added as a draft.") : t("{n} added as drafts.", { n: warnings.length })} ${[...new Set(warnings)].map((w) => t(w)).join(" ")}` : "", busy ? waitingText(t, busy) : ""].filter(Boolean).join(" "));
    }
    await close();
  }

  async function retry() {
    setError("");
    const list = rows.filter((r) => r.waiting);
    setProgress({ done: 0, total: list.length });
    let done = 0;
    let still = 0;
    const other: string[] = [];
    for (const r of list) {
      const res = await retryImportRowAction(agencyId, importId, r.id);
      if (!res.ok) other.push(`${r.title}: ${t(res.error ?? "could not be published")}`);
      else {
        if (res.retry) still++;
        else if (res.warning) other.push(res.warning);
        patchRow(r.id, { waiting: !!res.retry });
      }
      setProgress({ done: ++done, total: list.length });
    }
    setProgress(null);
    if (still || other.length) setError([...other, still ? waitingText(t, still) : ""].filter(Boolean).join(" "));
  }

  async function close() {
    await finishImportAction(agencyId, importId);
    router.push(`/zeen/${agencyId}/kb?tab=trips`);
    router.refresh();
  }

  async function discard() {
    await discardImportAction(agencyId, importId);
    router.push(`/zeen/${agencyId}/kb?tab=import`);
    router.refresh();
  }

  const shown = all ? rows : rows.slice(0, SHOWN);
  return (
    <div>
      <nav aria-label={t("Breadcrumb")} className="mb-3 flex items-center gap-2 text-[13.5px] text-dim">
        <Link href={`/zeen/${agencyId}/kb`} className="text-mist no-underline">{t("Knowledge base")}</Link>
        <span>/</span>
        <Link href={`/zeen/${agencyId}/kb?tab=import`} className="text-mist no-underline">{t("Import")}</Link>
        <span>/</span>
        <span className="text-frost">{t("Review")}</span>
      </nav>
      <PageHeader
        title={t("Review your import")}
        subtitle={<>{t("We read")} <b className="font-mono text-frost">{filename}</b> {t("and found")} {pluralOf(t, rows.length, "item")}{skipped.length ? ` (${pluralOf(t, skipped.length, "row")} ${t("skipped")})` : ""}{t(". Check them, then add them to your knowledge base.")}</>}
        actions={
          finished ? <>
            {waiting.length > 0 && <GlassButton onClick={retry}>{t("Try again (")}{waiting.length} {t("waiting)")}</GlassButton>}
            <PrimaryButton onClick={close}>{t("Done")}</PrimaryButton>
          </> : progress && rows.some((r) => r.waiting) && chosen.length === 0 ? <GlassButton disabled onClick={retry}>{t("Publishing")} {progress.done} of {progress.total}...</GlassButton> : <>
            <GlassButton disabled={progress !== null} onClick={discard}>{t("Discard import")}</GlassButton>
            <PrimaryButton disabled={progress !== null || chosen.length === 0} onClick={addAll}>
              <ZIcon name="check" size={16} strokeWidth={2.4} />
              {progress ? `Adding ${progress.done} of ${progress.total}...` : `Add ${chosen.length} selected`}
            </PrimaryButton>
          </>
        }
      />
      {error && <div role="alert" className="mb-4 rounded-[14px] border border-[rgba(255,155,176,0.4)] bg-[rgba(255,92,122,0.08)] px-4 py-3 text-[14px] text-ember-text">{t(error)}</div>}
      {(skipped.length > 0 || ignored.length > 0) && (
        <div role="status" className="mb-4 rounded-[14px] border border-[rgba(255,210,122,0.35)] bg-[rgba(255,210,122,0.07)] px-4 py-3 text-[13.5px] leading-[1.6] text-soft">
          {skipped.length > 0 && <div><b className="text-frost">{t("Left out:")}</b> {skipped.slice(0, 10).map((s) => `row ${s.rowNumber} (${s.reason})`).join(", ")}{skipped.length > 10 ? ` and ${skipped.length - 10} more` : ""}.</div>}
          {ignored.length > 0 && <div><b className="text-frost">{t("Columns not read:")}</b> {ignored.slice(0, 12).join(", ")}{t(". The template has the column names Zeen reads.")}</div>}
        </div>
      )}
      <div className="mb-[18px] grid grid-cols-4 gap-3">
        {([["Trips", count("trip"), "text-frost"], ["Packages", count("package"), "text-frost"], ["FAQs", count("faq"), "text-frost"], ["Need checking", needCheck, "text-amber"]] as const).map(([label, n, tone]) => (
          <Card key={label} className="rounded-[18px] px-[18px] py-4">
            <div className="text-[13px] text-mist">{t(label)}</div>
            <div className={cx("mt-[6px] text-[26px] font-semibold", tone)}>{n}</div>
          </Card>
        ))}
      </div>
      <div className="grid grid-cols-[minmax(0,1fr)_400px] items-start gap-[18px]">
        <Card className="overflow-hidden">
          <div className="flex items-center gap-[10px] px-[18px] py-4">
            <MonoLabel>{t("Found in")} {filename}</MonoLabel>
            <span className="flex-1" />
            <span className="text-[13px] text-mist">{chosen.length} {t("selected")}</span>
          </div>
          {shown.map((r) => {
            const k = KIND[r.kind];
            const st = status(r.issues);
            return (
              <div key={r.id} className={cx("flex items-center gap-[14px] border-t border-[rgba(255,255,255,0.06)] px-[18px] py-[14px]", r.id === selId && "bg-[rgba(92,200,255,0.06)] shadow-[inset_2px_0_0_#5CC8FF]")}>
                <button type="button" role="checkbox" aria-checked={r.include} aria-label={`Include ${r.title}`} disabled={progress !== null || r.added} onClick={() => { patchRow(r.id, { include: !r.include }); void toggleImportRowAction(agencyId, importId, r.id, !r.include); }} className={cx("flex size-[18px] shrink-0 cursor-pointer items-center justify-center rounded-[5px] p-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan", r.include ? "bg-mint text-void" : "border-[1.5px] border-[rgba(255,255,255,0.3)]")}>
                  {r.include && <ZIcon name="check" size={12} strokeWidth={3} />}
                </button>
                <button type="button" onClick={() => setSelId(r.id)} aria-label={`Look at ${r.title}`} className="flex min-w-0 flex-1 cursor-pointer items-center gap-[14px] text-left text-frost focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan">
                  <span className="inline-flex size-[34px] shrink-0 items-center justify-center rounded-xl border" style={{ background: `${k.color}1A`, borderColor: `${k.color}40`, color: k.color }}><ZIcon name={k.icon} size={16} /></span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-2"><span className="truncate text-[15px]">{r.title}</span><Pill color="#C9CCD4">{t(k.label)}</Pill></span>
                    <span className="mt-[3px] block text-[12.5px] text-dim">{r.added ? t("Added") : r.issues[0] === "Duplicate" ? `Already in your knowledge base · Row ${r.rowNumber}` : r.summary}</span>
                  </span>
                  <Pill color={st.color} dot>{r.added ? t("Added") : t(st.text)}</Pill>
                </button>
              </div>
            );
          })}
          {rows.length > SHOWN && (
            <div className="border-t border-[rgba(255,255,255,0.06)] px-[18px] py-[14px] text-[13px] text-dim">
              {t("Showing")} {shown.length} of {rows.length} · <button type="button" onClick={() => setAll(!all)} className="cursor-pointer text-cyan-text">{all ? t("Show fewer") : t("Show all")}</button>
            </div>
          )}
        </Card>
        {sel && <RowEditor key={sel.id + sel.issues.join()} agencyId={agencyId} importId={importId} row={sel} symbol={symbol} filename={filename} onSaved={(issues, edit) => patchRow(sel.id, { issues, edit, title: edit.name || sel.title })} />}
      </div>
    </div>
  );
}

function RowEditor({ agencyId, importId, row, symbol, filename, onSaved }: { agencyId: string; importId: string; row: ReviewRow; symbol: string; filename: string; onSaved: (issues: string[], edit: ReviewRow["edit"]) => void }) {
  const t = useT();
  const router = useRouter();
  const [e, setE] = useState(row.edit);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const k = KIND[row.kind];
  const st = status(row.issues);
  const textKind = row.kind === "faq" || row.kind === "info";

  async function save() {
    setBusy(true);
    setError("");
    const r = await fixImportRowAction(agencyId, importId, row.id, { name: e.name, nights: e.nights, price: e.price.trim() === "" ? "" : e.price, answer: e.answer });
    setBusy(false);
    onSaved(r.issues, e);
  }
  async function openFull() {
    setBusy(true);
    setError("");
    const r = await openImportRowInEditorAction(agencyId, importId, row.id);
    setBusy(false);
    if (!r.ok) return setError(r.error);
    router.push(r.url);
  }

  return (
    <Card as="aside" className="sticky top-5 p-[22px]">
      <div className="flex items-center gap-[10px]">
        <Pill color={st.color} dot>{row.added ? t("Added") : t(st.text)}</Pill>
        <span className="text-[13px] text-dim">{t("Draft")} {k.label.toLowerCase()}</span>
      </div>
      {row.issues.some((x) => x.startsWith("Check") || x === "Trip not found") && (
        <div className="mt-3 rounded-xl border border-[rgba(255,210,122,0.35)] px-3 py-2 text-[13px] leading-[1.5] text-amber">{row.issues.join(" · ")}{t(". This row will be added as a draft: fix it in the full editor, then publish it.")}</div>
      )}
      <Field className="mt-[14px]" label={row.kind === "faq" ? t("Question") : row.kind === "info" ? t("Title") : `${t(k.label)} ${t("name")}`}>{(id) => <Input id={id} value={e.name} onChange={(x) => setE({ ...e, name: x.target.value })} />}</Field>
      {row.kind === "trip" && (
        <div className="mt-4 grid grid-cols-2 gap-[14px]">
          <Field label={t("Nights")}>{(id) => <Input id={id} inputMode="numeric" value={e.nights} onChange={(x) => setE({ ...e, nights: x.target.value })} />}</Field>
          <Field label={t("Price from pp")}>{(id) => <MoneyInput id={id} symbol={symbol} placeholder={t("Add a price")} value={e.price} onChange={(x) => setE({ ...e, price: x.target.value })} />}</Field>
        </div>
      )}
      {row.kind === "package" && <Field className="mt-4" label={t("Price for the whole group")}>{(id) => <MoneyInput id={id} symbol={symbol} placeholder={t("Add a price")} value={e.price} onChange={(x) => setE({ ...e, price: x.target.value })} />}</Field>}
      {textKind && <Field className="mt-4" label={row.kind === "faq" ? t("Answer") : t("Content")}>{(id) => <Textarea id={id} rows={4} value={e.answer} onChange={(x) => setE({ ...e, answer: x.target.value })} />}</Field>}
      <div className="mt-[14px]">
        <div className="mb-2 text-[13.5px] text-soft">{t("From your spreadsheet")}</div>
        <div className="mt-[-1px] overflow-hidden rounded-[14px] border border-[rgba(255,255,255,0.08)] bg-[rgba(255,255,255,0.025)]">
          {Object.entries(row.raw).map(([c, v]) => (
            <div key={c} className="flex justify-between gap-[10px] border-t border-[rgba(255,255,255,0.06)] px-3 py-2 text-[13px] first:border-t-0">
              <span className="font-mono text-dim">{c}</span>
              <span className="truncate text-right">{v}</span>
            </div>
          ))}
          {row.issues.includes("Needs a price") && (
            <div className="flex justify-between gap-[10px] border-t border-[rgba(255,255,255,0.06)] px-3 py-2 text-[13px]"><span className="font-mono text-dim">{t("price")}</span><span className="text-amber">{t("empty")}</span></div>
          )}
        </div>
        <div className="mt-2 text-[13px] leading-[1.5] text-dim">{t("Row")} {row.rowNumber} · {filename}</div>
      </div>
      {error && <div role="alert" className="mt-3 text-[13px] text-ember-text">{t(error)}</div>}
      <div className="mt-4 flex gap-2">
        <GlassButton className="flex-1" disabled={busy || row.added} onClick={openFull}>{t("Open full editor")}</GlassButton>
        <PrimaryButton className="flex-1" disabled={busy || row.added} onClick={save}>{busy ? t("Saving...") : t("Save")}</PrimaryButton>
      </div>
    </Card>
  );
}
