"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Card, Field, GlassButton, Hint, Input, MonoLabel, PageHeader, PickChip, Pill, PrimaryButton, Select, Textarea, ToggleRow, ZIcon, cx } from "@/components/zeen";
import { FeatureVote, type Vote } from "@/components/zeen/kb/FeatureVote";
import { ChatPreview } from "@/components/zeen/kb/parts";
import { ConfirmRemove } from "@/components/zeen/kb/parts";
import { useDocEditor } from "@/components/zeen/useDocEditor";
import { INFO_META, INFO_TYPES, REVIEW_EVERY, REVIEW_LABEL, type InfoFields } from "@/lib/zeen/kb/info";
import { deleteInfoAction, saveInfoAction, voteFeatureAction } from "../actions";
import { useT } from "@/components/wa/i18n";

type Props = {
  agencyId: string;
  agencyName: string;
  agentName: string;
  initial: { id: string | null; status: "DRAFT" | "LIVE" | null; fields: InfoFields };
  /** Places the agency sells (the trips' destinations), offered as "linked destinations". */
  destinations: string[];
  /** The trips that point at this card for their visa note. */
  usedBy: { title: string; kind: string }[];
  attachmentVote: Vote;
};

export function InfoEditor({ agencyId, agencyName, agentName, initial, destinations, usedBy, attachmentVote }: Props) {
  const tl = useT();
  const router = useRouter();
  const [f, setF] = useState<InfoFields>(initial.fields);
  const upd = (patch: Partial<InfoFields>) => setF((x) => ({ ...x, ...patch }));
  const [liveNow, setLiveNow] = useState(initial.status !== "DRAFT");
  const { id, busy, note, saveNow } = useDocEditor({
    value: f,
    initialId: initial.id,
    initialStatus: initial.status,
    canSave: f.title.trim().length > 0,
    autosave: false,
    save: (docId, value, publish) => saveInfoAction(agencyId, docId, value, publish),
    editPath: (docId) => `/zeen/${agencyId}/kb/info/${docId}/edit`,
    doneHref: `/zeen/${agencyId}/kb?tab=info`,
  });
  const places = [...destinations, ...f.destinations.filter((d) => !destinations.includes(d))];
  const advice = f.type === "visas" ? "Please also check official government advice before you travel." : "Please check official advice before you travel.";
  const reply = [f.content || "The content will appear here.", f.officialAdvice ? advice : "", `${agentName}, ${agencyName}`].filter(Boolean).join(" ");

  return (
    <div>
      <nav aria-label={tl("Breadcrumb")} className="mb-3 flex items-center gap-2 text-[13.5px] text-dim">
        <Link href={`/zeen/${agencyId}/kb`} className="text-mist no-underline">{tl("Knowledge base")}</Link>
        <span>/</span>
        <Link href={`/zeen/${agencyId}/kb?tab=info`} className="text-mist no-underline">{tl("General info")}</Link>
        <span>/</span>
        <span className="text-frost">{id ? tl("Edit info") : tl("New info")}</span>
      </nav>
      <PageHeader
        title={id ? tl("Edit general info") : tl("Add general info")}
        subtitle={tl("Agency facts Zeen can use in any conversation.")}
        actions={
          <>
            <GlassButton href={`/zeen/${agencyId}/kb?tab=info`}>{tl("Cancel")}</GlassButton>
            <PrimaryButton disabled={busy !== null} onClick={() => saveNow(liveNow)}>
              <ZIcon name="check" size={16} strokeWidth={2.4} />
              {busy ? tl("Saving...") : tl("Save info")}
            </PrimaryButton>
          </>
        }
      />
      {note?.kind === "error" && <div role="alert" className="mb-4 rounded-[14px] border border-[rgba(255,155,176,0.4)] bg-[rgba(255,92,122,0.08)] px-4 py-3 text-[14px] text-ember-text">{note.text}</div>}
      <div className="grid grid-cols-[minmax(0,1fr)_380px] items-start gap-5">
        <div className="flex min-w-0 flex-col gap-4">
          <Card as="section" className="p-6">
            <h2 className="m-0 text-[19px] font-semibold">{tl("What is it about?")}</h2>
            <div className="mt-1 text-[13.5px] text-mist">{tl("Pick a type so Zeen knows when to use it.")}</div>
            <div role="radiogroup" aria-label={tl("Type")} className="mt-2 grid grid-cols-4 gap-2">
              {INFO_TYPES.map((t) => {
                const m = INFO_META[t];
                const on = f.type === t;
                return (
                  <button key={t} type="button" role="radio" aria-checked={on} onClick={() => upd({ type: t, officialAdvice: t === "visas" ? true : f.officialAdvice })} className={cx("flex cursor-pointer items-center gap-[10px] rounded-[14px] p-3 text-left text-[13.5px] text-frost focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan", on ? "border-[1.5px]" : "border border-[rgba(255,255,255,0.10)] bg-[rgba(255,255,255,0.02)]")} style={on ? { background: `${m.color}1A`, borderColor: m.color } : undefined}>
                    <ZIcon name={m.icon} size={17} style={{ color: m.color }} />
                    {m.label}
                  </button>
                );
              })}
            </div>
            <Field className="mt-4" label={tl("Title")}>{(fid) => <Input id={fid} value={f.title} onChange={(e) => upd({ title: e.target.value })} />}</Field>
            <Field className="mt-4" label={tl("Content")} hint={tl("Write it as facts. Zeen turns it into a friendly reply.")}>{(fid) => <Textarea id={fid} rows={6} value={f.content} onChange={(e) => upd({ content: e.target.value })} />}</Field>
          </Card>

          <Card as="section" className="p-6">
            <h2 className="m-0 text-[19px] font-semibold">{tl("When Zeen uses it")}</h2>
            <div className="mt-1 text-[13.5px] text-mist">{tl("Helps Zeen pick the right info for each chat.")}</div>
            <Field className="mt-4" label={tl("Use when customers ask about")}>{(fid) => <Input id={fid} placeholder={INFO_META[f.type].when.replace("When customers ", "")} value={f.useWhen} onChange={(e) => upd({ useWhen: e.target.value })} />}</Field>
            <div className="mt-4">
              <div className="mb-2 text-[13.5px] text-soft" id="info-places">{tl("Linked destinations")}</div>
              {places.length === 0 ? (
                <div className="text-[13px] text-dim">{tl("Add a trip with a destination and it will appear here.")}</div>
              ) : (
                <div role="group" aria-labelledby="info-places" className="flex flex-wrap gap-2">
                  {places.map((d) => <PickChip key={d} label={d} on={f.destinations.includes(d)} onClick={() => upd({ destinations: f.destinations.includes(d) ? f.destinations.filter((x) => x !== d) : [...f.destinations, d] })} />)}
                </div>
              )}
            </div>
            <div className="mt-4 grid grid-cols-2 gap-[14px]">
              <Field label={<>{tl("Source link")} <span className="text-dim">{tl("(optional)")}</span></>}>{(fid) => <Input id={fid} inputMode="url" placeholder={tl("https://")} value={f.sourceUrl} onChange={(e) => upd({ sourceUrl: e.target.value })} />}</Field>
              <Field label={tl("Review by")} hint={tl("We remind you to check it.")}>{(fid) => <Select id={fid} value={f.reviewEvery} onChange={(reviewEvery) => upd({ reviewEvery })} options={REVIEW_EVERY.map((r) => ({ value: r, label: REVIEW_LABEL[r] }))} />}</Field>
            </div>
            <div className="mt-4">
              <div className="mb-2 flex items-center gap-2 text-[13.5px] text-soft">{tl("Attachment")} <span className="text-dim">{tl("(optional)")}</span><Pill color="#C7B0FF" dot>{tl("Coming soon")}</Pill></div>
              <div className="rounded-[14px] border border-dashed border-[rgba(255,255,255,0.16)] p-4">
                <div className="mb-3 flex items-center gap-3 text-[13.5px] text-mist"><ZIcon name="upload" size={17} className="shrink-0" />{tl("Drop a PDF. Zeen reads it, and can send it in chat when asked.")}</div>
                <FeatureVote initial={attachmentVote} onVote={(a) => voteFeatureAction(agencyId, "pdf_attachments", a)} />
              </div>
            </div>
            <div className="mt-[10px]">
              <ToggleRow box="content" title={tl("Add “please check official advice” to replies")} description={tl("Recommended for visa and health info")} checked={f.officialAdvice} onChange={(officialAdvice) => upd({ officialAdvice })} />
              <ToggleRow box="content" title={tl("Live now")} description={liveNow ? undefined : tl("Saved as a draft: Zeen will not use it yet")} checked={liveNow} onChange={setLiveNow} />
            </div>
          </Card>
          {id && (
            <div className="flex justify-end">
              <ConfirmRemove title={tl("Remove this info card?")} description={tl("Zeen will stop using it straight away. This cannot be undone.")} onConfirm={async () => { await deleteInfoAction(agencyId, id); router.push(`/zeen/${agencyId}/kb?tab=info`); router.refresh(); }} />
            </div>
          )}
        </div>

        <aside className="sticky top-5">
          <MonoLabel className="mb-[10px]">{tl("Preview in WhatsApp")}</MonoLabel>
          <Card className="p-[18px]">
            <ChatPreview question={f.useWhen ? `Can you tell me about ${f.useWhen.toLowerCase()}?` : f.title ? `Can you tell me about ${f.title.toLowerCase()}?` : tl("Your customer's question")} caption={<><ZIcon name="book" size={12} />{tl("Answered from General info ›")} {f.title || tl("this card")}</>}>
              {reply}
            </ChatPreview>
          </Card>
          <Card className="mt-4 px-5 py-[18px]">
            <MonoLabel>{tl("Also used by")}</MonoLabel>
            {usedBy.length === 0 ? (
              <Hint>{tl("No trip points at this yet. Pick it under Rules & handoff in a trip.")}</Hint>
            ) : (
              usedBy.map((u) => (
                <div key={u.title} className="mt-[10px] flex items-center gap-[10px] border-t border-[rgba(255,255,255,0.06)] pt-[9px] text-[14px]">
                  <ZIcon name="send" size={15} className="text-mist" />
                  <span className="flex-1">{u.title}</span>
                  <span className="font-mono text-[11.5px] text-dim">{u.kind}</span>
                </div>
              ))
            )}
          </Card>
        </aside>
      </div>
    </div>
  );
}
