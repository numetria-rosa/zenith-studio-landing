"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Card, Field, GlassButton, Hint, Input, MonoLabel, PrimaryButton, Textarea, ZIcon, cx } from "@/components/zeen";
import { ConfirmRemove } from "@/components/zeen/kb/parts";
import { INFO_META, reviewDue, type InfoFields, type InfoType } from "@/lib/zeen/kb/info";
import { deleteInfoAction, saveInfoAction } from "./actions";
import { useT } from "@/components/wa/i18n";

/** One card on the tab. `id` is null for a standard card nobody has filled in yet. */
export type InfoCard = { key: string; id: string | null; status: "DRAFT" | "LIVE" | null; type: InfoType; fields: InfoFields; defaultTitle: string };

/** The General info tab: the six standard cards (empty until filled in) plus any extra ones, and an editor for the picked card. */
export function InfoTab({ agencyId, cards }: { agencyId: string; cards: InfoCard[] }) {
  const t = useT();
  const [sel, setSel] = useState<string | null>(cards[0]?.key ?? null);
  const card = cards.find((c) => c.key === sel) ?? null;
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_380px] items-start gap-[18px]">
      <div>
        <div className="mb-[14px] text-[14px] text-mist">{t("Facts about your agency that aren’t a trip or a single question. Zeen reads these to answer in context.")}</div>
        <div className="grid grid-cols-2 gap-[14px]">
          {cards.map((c) => {
            const m = INFO_META[c.type];
            const on = c.key === sel;
            const empty = !c.id;
            return (
              <button key={c.key} type="button" onClick={() => setSel(c.key)} aria-pressed={on} className={cx("block w-full cursor-pointer rounded-[22px] border border-[rgba(255,255,255,0.09)] bg-card p-[18px] text-left text-frost shadow-[inset_0_1px_0_rgba(255,255,255,0.05)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan", on && "shadow-[0_0_0_2px_rgba(92,200,255,0.55)]!")}>
                <div className="flex items-start gap-3">
                  <span className="inline-flex size-[38px] shrink-0 items-center justify-center rounded-xl border" style={{ background: `${m.color}1A`, borderColor: `${m.color}45`, color: m.color }}>
                    <ZIcon name={m.icon} size={18} />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="text-[15.5px] font-semibold">{c.fields.title || c.defaultTitle}</div>
                    <div className={cx("mt-[5px] text-[13px] leading-[1.5]", empty ? "text-dim" : "text-mist")}>{empty ? t("Not filled in yet. Add it so Zeen can answer.") : c.fields.content ? c.fields.content.slice(0, 140) + (c.fields.content.length > 140 ? "…" : "") : t("No content yet.")}</div>
                    <div className="mt-[10px] font-mono text-[11px] text-dim">
                      {c.fields.useWhen ? `When customers ask about ${c.fields.useWhen}` : m.when}
                      {c.status === "DRAFT" && <span className="ml-2 text-amber">{t("DRAFT")}</span>}
                      {c.id && reviewDue(c.fields) && <span className="ml-2 text-amber">{t("CHECK THIS")}</span>}
                    </div>
                  </div>
                </div>
              </button>
            );
          })}
          <Link href={`/zeen/${agencyId}/kb/info/new`} className="flex min-h-[120px] items-center justify-center gap-[10px] rounded-[22px] border border-dashed border-[rgba(255,255,255,0.18)] bg-[rgba(255,255,255,0.015)] text-[14.5px] text-soft no-underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan">
            <ZIcon name="plus" size={18} />
            {t("Add info")}
          </Link>
        </div>
      </div>
      {card && <InfoEdit key={card.key} agencyId={agencyId} card={card} onRemoved={() => setSel(cards.find((c) => c.key !== card.key)?.key ?? null)} />}
    </div>
  );
}

function InfoEdit({ agencyId, card, onRemoved }: { agencyId: string; card: InfoCard; onRemoved: () => void }) {
  const t = useT();
  const router = useRouter();
  const [f, setF] = useState<InfoFields>({ ...card.fields, title: card.fields.title || card.defaultTitle });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const upd = (patch: Partial<InfoFields>) => setF((x) => ({ ...x, ...patch }));

  async function save() {
    setBusy(true);
    setError("");
    const r = await saveInfoAction(agencyId, card.id, f, true);
    setBusy(false);
    if (!r.ok) return setError(r.error);
    if (r.warning) return setError(r.warning);
    router.refresh();
  }

  return (
    <Card as="aside" className="sticky top-5 p-[22px]">
      <div className="flex items-center justify-between">
        <MonoLabel>{t("Edit info")}</MonoLabel>
        {card.id && <ConfirmRemove title={t("Remove this info?")} description={t("Zeen will stop using it straight away. This cannot be undone.")} onConfirm={async () => { await deleteInfoAction(agencyId, card.id!); onRemoved(); router.refresh(); }} />}
      </div>
      <Field className="mt-4" label={t("Title")}>{(id) => <Input id={id} value={f.title} onChange={(e) => upd({ title: e.target.value })} />}</Field>
      <Field className="mt-[14px]" label={t("Content")}>{(id) => <Textarea id={id} rows={7} className="text-[14.5px]!" value={f.content} onChange={(e) => upd({ content: e.target.value })} />}</Field>
      <Field className="mt-[14px]" label={t("Zeen uses this")}>{(id) => <Input id={id} placeholder={INFO_META[card.type].when.replace("When customers ", "")} value={f.useWhen} onChange={(e) => upd({ useWhen: e.target.value })} />}</Field>
      <Field className="mt-[14px]" label={<>{t("Source link")} <span className="text-dim">{t("(optional)")}</span></>}>{(id) => <Input id={id} inputMode="url" placeholder={t("https://")} value={f.sourceUrl} onChange={(e) => upd({ sourceUrl: e.target.value })} />}</Field>
      {error && <div role="alert" className="mt-3 rounded-xl border border-[rgba(255,155,176,0.4)] bg-[rgba(255,92,122,0.08)] px-3 py-2 text-[13px] text-ember-text">{t(error)}</div>}
      <div className="mt-4 flex gap-2">
        <GlassButton className="flex-1" disabled={busy} onClick={() => { setF({ ...card.fields, title: card.fields.title || card.defaultTitle }); setError(""); }}>{t("Cancel")}</GlassButton>
        <PrimaryButton className="flex-1" disabled={busy} onClick={save}>{busy ? t("Saving...") : t("Save")}</PrimaryButton>
      </div>
      <Hint className="text-center">
        {card.id ? <Link href={`/zeen/${agencyId}/kb/info/${card.id}/edit`} className="text-cyan-text no-underline">{t("Open the full form")}</Link> : <Link href={`/zeen/${agencyId}/kb/info/new?type=${card.type}`} className="text-cyan-text no-underline">{t("Open the full form")}</Link>} {t("for destinations, review reminders and more.")}
      </Hint>
    </Card>
  );
}
