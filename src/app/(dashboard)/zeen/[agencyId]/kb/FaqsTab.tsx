"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { Card, Field, GlassButton, Input, MonoLabel, Pill, PrimaryButton, Select, Textarea, ZIcon, cx } from "@/components/zeen";
import { ConfirmRemove, ChatPreview, WordingPills } from "@/components/zeen/kb/parts";
import { FAQ_CATEGORIES, type FaqFields } from "@/lib/zeen/kb/faq";
import { deleteFaqAction, saveFaqAction } from "./actions";
import { useT } from "@/components/wa/i18n";

export type FaqRow = { id: string; status: "DRAFT" | "LIVE"; fields: FaqFields; used: number };

/** The FAQs & policies tab: the questions grouped by category on the left, the picked one editable on the right. */
export function FaqsTab({ agencyId, faqs }: { agencyId: string; faqs: FaqRow[] }) {
  const t = useT();
  const [selId, setSelId] = useState<string | null>(faqs[0]?.id ?? null);
  const [q, setQ] = useState("");
  const groups = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const shown = faqs.filter((f) => !needle || f.fields.question.toLowerCase().includes(needle) || f.fields.alts.some((a) => a.toLowerCase().includes(needle)));
    const names = [...FAQ_CATEGORIES, ...new Set(shown.map((f) => f.fields.category).filter((c) => !(FAQ_CATEGORIES as readonly string[]).includes(c)))];
    return names.map((name) => ({ name, items: shown.filter((f) => f.fields.category === name) })).filter((g) => g.items.length > 0);
  }, [faqs, q]);
  const sel = faqs.find((f) => f.id === selId) ?? null;

  if (faqs.length === 0) {
    return (
      <Card className="flex flex-col items-center gap-3 px-6 py-14 text-center">
        <div className="text-[17px] font-semibold">{t("No FAQs yet")}</div>
        <p className="m-0 max-w-[460px] text-[14px] leading-[1.5] text-mist">{t("Add the questions customers ask most, with the answer you want them to get. Zeen gives your answer word for word.")}</p>
        <PrimaryButton href={`/zeen/${agencyId}/kb/faqs/new`} className="mt-2">
          <ZIcon name="plus" size={16} strokeWidth={2} />
          {t("Add an FAQ")}
        </PrimaryButton>
      </Card>
    );
  }

  return (
    <div className="grid grid-cols-[380px_minmax(0,1fr)] items-start gap-[18px]">
      <Card className="overflow-hidden">
        <div className="p-[14px]">
          <div className="relative">
            <span className="absolute left-[13px] top-3 text-mist"><ZIcon name="search" size={17} /></span>
            <Input aria-label={t("Search questions")} placeholder={t("Search questions")} value={q} onChange={(e) => setQ(e.target.value)} className="h-10! pl-[38px]! text-[14px]!" />
          </div>
        </div>
        {groups.length === 0 && <p className="m-0 px-[18px] pb-5 text-[13.5px] text-mist">{t("No question matches.")}</p>}
        {groups.map((g) => (
          <div key={g.name} className="py-[6px]">
            <div className="flex justify-between px-[18px] pb-[6px] pt-3">
              <MonoLabel className="text-[10.5px]!">{g.name}</MonoLabel>
              <span className="font-mono text-[11px] text-dim">{g.items.length}</span>
            </div>
            {g.items.map((f) => (
              <button key={f.id} type="button" onClick={() => setSelId(f.id)} aria-pressed={f.id === selId} className={cx("flex w-full cursor-pointer items-center gap-[10px] px-[18px] py-[10px] text-left text-[14px] text-frost focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-cyan", f.id === selId && "bg-[rgba(92,200,255,0.08)] shadow-[inset_2px_0_0_#5CC8FF]")}>
                <span className="flex-1">{f.fields.question}{f.status === "DRAFT" && <span className="ml-2 font-mono text-[10.5px] uppercase text-dim">{t("Draft")}</span>}</span>
                <span className="font-mono text-[11px] text-dim">{f.used}×</span>
              </button>
            ))}
          </div>
        ))}
      </Card>
      {sel && <FaqEdit key={sel.id} agencyId={agencyId} row={sel} onRemoved={() => setSelId(faqs.find((f) => f.id !== sel.id)?.id ?? null)} />}
    </div>
  );
}

function FaqEdit({ agencyId, row, onRemoved }: { agencyId: string; row: FaqRow; onRemoved: () => void }) {
  const t = useT();
  const router = useRouter();
  const [f, setF] = useState<FaqFields>(row.fields);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const upd = (patch: Partial<FaqFields>) => setF((x) => ({ ...x, ...patch }));

  async function save() {
    setBusy(true);
    setError("");
    const r = await saveFaqAction(agencyId, row.id, f, true);
    setBusy(false);
    if (!r.ok) return setError(r.error);
    if (r.warning) return setError(r.warning);
    router.refresh();
  }

  return (
    <Card className="p-6">
      <div className="flex items-center gap-[10px]">
        <Pill color="#5CC8FF">{f.category}</Pill>
        <span className="font-mono text-[12px] text-dim">{row.used === 0 ? t("Not used yet") : (row.used === 1 ? t("Used {n} time this month", { n: row.used }) : t("Used {n} times this month", { n: row.used }))}</span>
        <span className="flex-1" />
        <ConfirmRemove title={t("Remove this FAQ?")} description={t("Zeen will stop using it straight away. This cannot be undone.")} onConfirm={async () => { await deleteFaqAction(agencyId, row.id); onRemoved(); router.refresh(); }} />
      </div>
      <Field className="mt-[18px]" label={t("Question")}>{(id) => <Input id={id} className="text-[16px]!" value={f.question} onChange={(e) => upd({ question: e.target.value })} />}</Field>
      <Field className="mt-4" label={<>{t("Answer")} <span className="text-dim">{t("· Zeen uses this word for word")}</span></>}>{(id) => <Textarea id={id} rows={4} className="text-[15px]!" value={f.answer} onChange={(e) => upd({ answer: e.target.value })} />}</Field>
      <div className="mt-4">
        <div className="mb-2 text-[13.5px] text-soft">{t("Customers also ask it as")}</div>
        <WordingPills items={f.alts} onChange={(alts) => upd({ alts })} />
      </div>
      <div className="mt-4 grid grid-cols-2 gap-[14px]">
        <Field label={t("Category")}>{(id) => <Select id={id} value={f.category} onChange={(category) => upd({ category })} options={(FAQ_CATEGORIES as readonly string[]).includes(f.category) ? FAQ_CATEGORIES.map((c) => ({ value: c as string, label: c })) : [{ value: f.category, label: f.category }, ...FAQ_CATEGORIES.map((c) => ({ value: c as string, label: c }))]} />}</Field>
        <Field label={t("Applies to")} hint={f.scope === "only" ? <Link href={`/zeen/${agencyId}/kb/faqs/${row.id}/edit`} className="text-cyan-text no-underline">{t("Pick which ones in the full form")}</Link> : undefined}>
          {(id) => <Select id={id} value={f.scope} onChange={(scope) => upd({ scope, only: scope === "all" ? [] : f.only })} options={[{ value: "all", label: "All trips" }, { value: "only", label: f.only.length ? `Only ${f.only.length} picked` : "Only the ones I pick" }]} />}
        </Field>
      </div>
      <div className="mt-[18px] rounded-2xl border border-[rgba(255,255,255,0.07)] bg-[rgba(255,255,255,0.02)] p-[14px]">
        <MonoLabel className="text-[10px]!">{t("Preview in WhatsApp")}</MonoLabel>
        <div className="mt-[10px]">
          <ChatPreview size="sm" question={f.question || t("Your customer's question")}>{f.answer || t("The answer will appear here.")}</ChatPreview>
        </div>
      </div>
      {error && <div role="alert" className="mt-3 rounded-xl border border-[rgba(255,155,176,0.4)] bg-[rgba(255,92,122,0.08)] px-3 py-2 text-[13px] text-ember-text">{t(error)}</div>}
      <div className="mt-4 flex justify-end gap-2">
        <GlassButton disabled={busy} onClick={() => { setF(row.fields); setError(""); }}>{t("Cancel")}</GlassButton>
        <PrimaryButton disabled={busy} onClick={save}>{busy ? t("Saving...") : t("Save FAQ")}</PrimaryButton>
      </div>
    </Card>
  );
}
