"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Card, Field, GlassButton, Hint, Input, MonoLabel, PageHeader, PickChip, PrimaryButton, Select, Textarea, ToggleRow, ZIcon } from "@/components/zeen";
import { ChatPreview, WordingPills } from "@/components/zeen/kb/parts";
import { ConfirmRemove } from "@/components/zeen/kb/parts";
import { useDocEditor } from "@/components/zeen/useDocEditor";
import { ANSWER_MAX, FAQ_CATEGORIES, similarFaq, type FaqFields } from "@/lib/zeen/kb/faq";
import { deleteFaqAction, saveFaqAction } from "../actions";
import { useT } from "@/components/wa/i18n";

type Props = {
  agencyId: string;
  agencyName: string;
  agentName: string;
  initial: { id: string | null; status: "DRAFT" | "LIVE" | null; fields: FaqFields };
  /** The trips and packages an FAQ can be limited to. */
  choices: { id: string; title: string }[];
  /** The agency's other FAQs, to warn about a similar one. */
  others: { id: string; question: string }[];
  /** Set when this FAQ answers a question customers asked and Zeen could not answer. */
  from: { id: string; question: string; count: number } | null;
};

const opts = (list: readonly string[], current: string) => (list.includes(current) ? list : [current, ...list]).map((v) => ({ value: v, label: v }));

export function FaqEditor({ agencyId, agencyName, agentName, initial, choices, others, from }: Props) {
  const t = useT();
  const router = useRouter();
  const [f, setF] = useState<FaqFields>(initial.fields);
  const [liveNow, setLiveNow] = useState(initial.status !== "DRAFT");
  const upd = (patch: Partial<FaqFields>) => setF((x) => ({ ...x, ...patch }));
  const { id, busy, note, saveNow } = useDocEditor({
    value: f,
    initialId: initial.id,
    initialStatus: initial.status,
    canSave: f.question.trim().length > 0,
    autosave: false,
    save: (docId, value, publish) => saveFaqAction(agencyId, docId, value, publish, from?.id),
    editPath: (docId) => `/zeen/${agencyId}/kb/faqs/${docId}/edit`,
    doneHref: `/zeen/${agencyId}/kb?tab=faqs`,
  });
  const similar = f.question.trim().length > 8 ? similarFaq(f.question, others.filter((o) => o.id !== id)) : null;
  const shownQuestion = f.alts[0] ?? f.question;
  const signOff = `${agentName}, ${agencyName}`;

  return (
    <div>
      <nav aria-label={t("Breadcrumb")} className="mb-3 flex items-center gap-2 text-[13.5px] text-dim">
        <Link href={`/zeen/${agencyId}/kb`} className="text-mist no-underline">{t("Knowledge base")}</Link>
        <span>/</span>
        <Link href={`/zeen/${agencyId}/kb?tab=faqs`} className="text-mist no-underline">{t("FAQs & policies")}</Link>
        <span>/</span>
        <span className="text-frost">{id ? t("Edit FAQ") : t("New FAQ")}</span>
      </nav>
      <PageHeader
        title={id ? t("Edit FAQ") : t("Add an FAQ")}
        subtitle={t("A question customers ask, with the answer Zeen should give.")}
        actions={
          <>
            <GlassButton href={`/zeen/${agencyId}/kb?tab=faqs`}>{t("Cancel")}</GlassButton>
            <PrimaryButton disabled={busy !== null} onClick={() => saveNow(liveNow)}>
              <ZIcon name="check" size={16} strokeWidth={2.4} />
              {busy ? t("Saving...") : t("Save FAQ")}
            </PrimaryButton>
          </>
        }
      />
      {note?.kind === "error" && <div role="alert" className="mb-4 rounded-[14px] border border-[rgba(255,155,176,0.4)] bg-[rgba(255,92,122,0.08)] px-4 py-3 text-[14px] text-ember-text">{note.text}</div>}
      <div className="grid grid-cols-[minmax(0,1fr)_380px] items-start gap-5">
        <div className="flex min-w-0 flex-col gap-4">
          <Card as="section" className="p-6">
            <h2 className="m-0 text-[19px] font-semibold">{t("Question & answer")}</h2>
            <div className="mt-1 text-[13.5px] text-mist">{t("Write the answer exactly as you want customers to read it.")}</div>
            <Field className="mt-4" label={t("Question")}>{(fid) => <Input id={fid} className="text-[16px]!" value={f.question} onChange={(e) => upd({ question: e.target.value })} />}</Field>
            <Field className="mt-4" label={t("Answer")} hint={<><span className="font-mono">{f.answer.length} / {ANSWER_MAX}</span> {t("· Keep it short. Zeen adds the greeting and sign-off.")}</>}>
              {(fid) => <Textarea id={fid} rows={5} maxLength={ANSWER_MAX} value={f.answer} onChange={(e) => upd({ answer: e.target.value })} />}
            </Field>
            <div className="mt-4">
              <div className="mb-2 text-[13.5px] text-soft">{t("Customers also ask it as")}</div>
              <WordingPills tall items={f.alts} onChange={(alts) => upd({ alts })} />
              <Hint>{t("Optional. Helps Zeen match questions written differently, in any language.")}</Hint>
            </div>
          </Card>

          <Card as="section" className="p-6">
            <h2 className="m-0 text-[19px] font-semibold">{t("Where it applies")}</h2>
            <div className="mt-1 text-[13.5px] text-mist">{t("Organise it and limit it to certain trips if needed.")}</div>
            <div className="mt-4 grid grid-cols-2 gap-[14px]">
              <Field label={t("Category")}>{(fid) => <Select id={fid} value={f.category} onChange={(category) => upd({ category })} options={opts(FAQ_CATEGORIES, f.category)} />}</Field>
              <Field label={t("Applies to")}>
                {(fid) => <Select id={fid} value={f.scope} onChange={(scope) => upd({ scope, only: scope === "all" ? [] : f.only })} options={[{ value: "all", label: "All trips and packages" }, { value: "only", label: "Only the ones I pick" }]} />}
              </Field>
            </div>
            <div className="mt-4">
              <div className="mb-2 text-[13.5px] text-soft" id="faq-only">{t("Or only these")}</div>
              {choices.length === 0 ? (
                <div className="text-[13px] text-dim">{t("Add a trip or package and it will appear here.")}</div>
              ) : (
                <div role="group" aria-labelledby="faq-only" className="flex flex-wrap gap-2">
                  {choices.map((c) => <PickChip key={c.id} label={c.title} on={f.only.includes(c.id)} onClick={() => { const only = f.only.includes(c.id) ? f.only.filter((x) => x !== c.id) : [...f.only, c.id]; upd({ only, scope: only.length ? "only" : "all" }); }} />)}
                </div>
              )}
            </div>
            <div className="mt-[10px]">
              <ToggleRow box="content" title={t("Hand off after answering")} description={t("Zeen answers, then passes the chat to your team")} checked={f.handoffAfter} onChange={(handoffAfter) => upd({ handoffAfter })} />
              <ToggleRow box="content" title={t("Live now")} description={liveNow ? undefined : t("Saved as a draft: Zeen will not use it yet")} checked={liveNow} onChange={setLiveNow} />
            </div>
          </Card>
          {id && (
            <div className="flex justify-end">
              <ConfirmRemove title={t("Remove this FAQ?")} description={t("Zeen will stop using it straight away. This cannot be undone.")} onConfirm={async () => { await deleteFaqAction(agencyId, id); router.push(`/zeen/${agencyId}/kb?tab=faqs`); router.refresh(); }} />
            </div>
          )}
        </div>

        <aside className="sticky top-5">
          <MonoLabel className="mb-[10px]">{t("Preview in WhatsApp")}</MonoLabel>
          <Card className="p-[18px]">
            <ChatPreview question={shownQuestion || t("Your customer's question")} caption={<><ZIcon name="book" size={12} />{t("Answered from FAQs ›")} {f.question || t("this FAQ")}</>}>
              {f.answer ? `${f.answer} ${signOff}` : `The answer will appear here. ${signOff}`}
            </ChatPreview>
          </Card>
          {from && (
            <div className="mt-4 flex gap-3 rounded-2xl border border-[rgba(255,210,122,0.3)] bg-[rgba(255,210,122,0.07)] px-4 py-[14px] text-[13.5px] leading-[1.5] text-[#E9DDBF]">
              <ZIcon name="sparkle" size={18} className="shrink-0 text-amber" />
              <span>{t("This answers")} <b>&ldquo;{from.question}&rdquo;</b>{t(", asked")} {from.count}{t("× and still unanswered. Saving it clears it from the list.")}</span>
            </div>
          )}
          {similar && (
            <div className="mt-3 flex gap-3 rounded-2xl border border-[rgba(255,255,255,0.08)] bg-[rgba(255,255,255,0.02)] px-4 py-[14px] text-[13.5px] leading-[1.5] text-mist">
              <ZIcon name="info" size={18} className="shrink-0 text-mist" />
              <span>{t("A similar FAQ exists:")} <Link href={`/zeen/${agencyId}/kb/faqs/${similar.id}/edit`} className="text-cyan-text no-underline">&ldquo;{similar.question}&rdquo;</Link>{t(". Keep both, or merge them.")}</span>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
