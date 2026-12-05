"use client";

import Link from "next/link";
import { plural as pluralOf } from "@/lib/whatsapp-umrah/plural";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Card, GlassButton, MonoLabel, PageHeader, PrimaryButton, Select, ZIcon, cx } from "@/components/zeen";
import { FIELDS, KIND_LABELS, mappingProblem, matchByName, type Mapping, type Suggestion } from "@/lib/zeen/kb/smart-import";
import type { ImportKind } from "@/lib/zeen/kb/import";
import { confirmSmartImportAction, discardImportAction } from "../../../importActions";
import { useT } from "@/components/wa/i18n";

const SKIP = "skip";
const GRID = "grid grid-cols-[minmax(0,1fr)_20px_minmax(0,1fr)_minmax(0,1fr)] items-center gap-3 px-[18px]";

/** Smart import's one extra step: the owner approves which column fills which field, before any value is read. */
export function MatchView({ agencyId, importId, filename, columns, header, samples, dayColumns, rowsAbove, mixed, rowCount, suggestion, ai }: { agencyId: string; importId: string; filename: string; columns: string[]; header: string[]; samples: string[]; dayColumns: boolean[]; rowsAbove: number; mixed: boolean; rowCount: number; suggestion: Suggestion; ai: boolean }) {
  const t = useT();
  const router = useRouter();
  const [kind, setKind] = useState<ImportKind>(suggestion.kind);
  const [mapping, setMapping] = useState<Mapping>(suggestion.mapping);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const problem = mappingProblem(kind, mapping, columns.length);
  const matched = mapping.filter(Boolean).length;
  // What the owner should know before approving the matches.
  const notes = [
    mixed ? t("This file seems to mix different kinds, such as holidays and questions. Smart import reads one kind per file: split it into separate files, or the other rows will come in wrong.") : "",
    rowsAbove ? (rowsAbove === 1 ? t("1 row above your headings was left out.") : t("{n} rows above your headings were left out.", { n: rowsAbove })) : "",
    ...(kind === "trip" ? columns.flatMap((name, i) => (dayColumns[i] && (mapping[i] === null || mapping[i] === "nights") ? [`${t("\"{name}\" counts days, not nights: an 8-day trip is usually 7 nights.", { name })} ${mapping[i] === "nights" ? t("Check this is right, or choose Not imported.") : t("It isn't imported, so add the nights yourself or use a nights column.")}`] : [])) : []),
  ].filter(Boolean);

  const changeKind = (next: ImportKind) => {
    setError("");
    setKind(next);
    setMapping(next === suggestion.kind ? suggestion.mapping : matchByName(next, header));
  };
  // A field belongs to one column: choosing it here takes it off any other.
  const choose = (i: number, value: string) => {
    setError("");
    setMapping((m) => m.map((field, j) => (j === i ? (value === SKIP ? null : value) : field === value ? null : field)));
  };

  async function next() {
    if (problem) return setError(problem);
    setBusy(true);
    setError("");
    const r = await confirmSmartImportAction(agencyId, importId, kind, mapping);
    if (!r.ok) { setBusy(false); return setError(r.error); }
    router.push(`/zeen/${agencyId}/kb/import/${importId}`);
    router.refresh();
  }
  async function cancel() {
    setBusy(true);
    await discardImportAction(agencyId, importId);
    router.push(`/zeen/${agencyId}/kb?tab=import`);
    router.refresh();
  }

  return (
    <div>
      <nav aria-label={t("Breadcrumb")} className="mb-3 flex items-center gap-2 text-[13.5px] text-dim">
        <Link href={`/zeen/${agencyId}/kb`} className="text-mist no-underline">{t("Knowledge base")}</Link>
        <span>/</span>
        <Link href={`/zeen/${agencyId}/kb?tab=import`} className="text-mist no-underline">{t("Import")}</Link>
        <span>/</span>
        <span className="text-frost">{t("Check the matches")}</span>
      </nav>
      <PageHeader
        title={t("Check the matches")}
        subtitle={<><b className="font-mono text-frost">{filename}</b> {t("has")} {pluralOf(t, rowCount, "row")}. {ai ? t("AI suggested these matches. Check each one, especially prices.") : t("AI couldn't suggest matches this time. Columns with the template's names are matched; choose the rest.")}</>}
        actions={
          <>
            <GlassButton disabled={busy} onClick={cancel}>{t("Cancel")}</GlassButton>
            <PrimaryButton disabled={busy} onClick={next}>{busy ? t("Reading your file...") : t("Continue to review")}</PrimaryButton>
          </>
        }
      />
      {error && <div role="alert" className="mb-4 rounded-[14px] border border-[rgba(255,155,176,0.4)] bg-[rgba(255,92,122,0.08)] px-4 py-3 text-[14px] text-ember-text">{t(error)}</div>}
      {notes.length > 0 && (
        <div role="status" className="mb-4 rounded-[14px] border border-[rgba(255,210,122,0.35)] bg-[rgba(255,210,122,0.07)] px-4 py-3 text-[13.5px] leading-[1.6] text-soft">
          {notes.map((n) => <div key={n}>{n}</div>)}
        </div>
      )}
      <div className="mb-4 flex items-center gap-3">
        <span className="text-[13.5px] text-soft">{t("This file lists")}</span>
        <Select aria-label={t("What this file lists")} className="w-[220px]!" value={kind} onChange={changeKind} options={(Object.keys(KIND_LABELS) as ImportKind[]).map((k) => ({ value: k, label: KIND_LABELS[k] }))} />
        <span className="text-[13px] text-dim">{matched} of {columns.length} {t("columns matched")}</span>
      </div>
      <Card className="overflow-hidden">
        <div className={cx(GRID, "py-3")}>
          <MonoLabel>{t("Your column")}</MonoLabel>
          <span />
          <MonoLabel>{t("Zeen field")}</MonoLabel>
          <MonoLabel>{t("From row")} {rowsAbove + 2}</MonoLabel>
        </div>
        {columns.map((name, i) => (
          <div key={i} className={cx(GRID, "border-t border-[rgba(255,255,255,0.06)] py-[10px] text-[14px]")}>
            <span className="truncate" title={name}>{name}</span>
            <ZIcon name="arrow" size={14} className="text-dim" />
            <Select aria-label={`Zeen field for ${name}`} className={cx(!mapping[i] && "border-[rgba(255,210,122,0.4)]! text-amber")} value={mapping[i] ?? SKIP} onChange={(v) => choose(i, v)} options={[{ value: SKIP, label: "Not imported" }, ...FIELDS[kind].map((f) => ({ value: f.key, label: f.label }))]} />
            <span className="truncate text-soft" title={samples[i]}>{samples[i] || t("(empty)")}</span>
          </div>
        ))}
      </Card>
      <p className="mt-3 text-[13px] text-dim">{t("Next you check every row, as with the template. Nothing is used by Zeen until you add it.")}</p>
    </div>
  );
}
