"use client";

import Link from "next/link";
import { plural as pluralOf } from "@/lib/whatsapp-umrah/plural";
import { useRouter } from "next/navigation";
import { useEffect, useId, useMemo, useState, useTransition } from "react";
import { DndContext, KeyboardSensor, PointerSensor, useDraggable, useDroppable, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { Avatar, Card, Field, GhostButton, Input, MoneyInput, PageHeader, PrimaryButton, Segmented, Select, ZIcon, cx, type ZIconName } from "@/components/zeen";
import { Modal } from "@/components/wa/ConfirmDialog";
import { formatMoney, symbolFor, type Currency } from "@/lib/zeen/kb/money";
import { BOARD_STAGES, STAGES, STAGE_META, sumValue, type FlagKind, type Stage } from "@/lib/zeen/leads";
import type { LeadCard, Teammate } from "@/lib/zeen/crm";
import { addLeadAction, setLeadStageAction, type NewLead } from "./actions";
import { useT } from "@/components/wa/i18n";

const FLAG_ICON: Record<FlagKind, ZIconName> = { expired: "clock", expires: "clock", follow_overdue: "clock", follow_today: "clock", follow: "clock", needs_you: "phone", quiet: "clock", departs: "send", qualifying: "sparkle" };
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const monthOf = (text: string | null) => MONTHS.find((m) => text?.toLowerCase().includes(m.toLowerCase())) ?? null;
const people = (t: (k: string, v?: Record<string, string | number>) => string, n: number | null) => (n ? pluralOf(t, n, "traveller") : null);

export function LeadsBoard({ agencyId, leads: saved, team, currency, meId }: { agencyId: string; leads: LeadCard[]; team: Teammate[]; currency: Currency; meId: string }) {
  const t = useT();
  const router = useRouter();
  const dndId = useId();
  const [view, setView] = useState<"board" | "list">("board");
  const [dest, setDest] = useState("");
  const [type, setType] = useState("");
  const [month, setMonth] = useState("");
  const [who, setWho] = useState("");
  const [q, setQ] = useState("");
  const [showLost, setShowLost] = useState(false);
  const [adding, setAdding] = useState<Stage | null>(null);
  const [toast, setToast] = useState("");
  // A move shows at once; if saving it fails it snaps back and says so.
  const [moved, setMoved] = useState<Record<string, Stage>>({});
  const [, start] = useTransition();
  const leads = useMemo(() => saved.map((l) => (moved[l.id] ? { ...l, stage: moved[l.id]! } : l)), [saved, moved]);

  useEffect(() => {
    if (!toast) return;
    const id = setTimeout(() => setToast(""), 6000);
    return () => clearTimeout(id);
  }, [toast]);

  function move(id: string, stage: Stage) {
    const lead = leads.find((l) => l.id === id);
    if (!lead || lead.stage === stage) return;
    setMoved((m) => ({ ...m, [id]: stage }));
    const undo = () => setMoved((m) => { const rest = { ...m }; delete rest[id]; return rest; });
    start(async () => {
      try {
        const r = await setLeadStageAction(agencyId, id, stage);
        if (!r.ok) { undo(); return setToast(t("{name} was not moved: {reason}", { name: lead.name, reason: t(r.error) })); }
        router.refresh();
      } catch {
        undo();
        setToast(`${lead.name} was not moved. Check your connection and try again.`);
      }
    });
  }

  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }), useSensor(KeyboardSensor));
  const onDragEnd = (e: DragEndEvent) => { if (e.over) move(String(e.active.id), e.over.id as Stage); };

  const uniq = (list: (string | null)[]) => [...new Set(list.filter((x): x is string => !!x))].sort();
  const needle = q.trim().toLowerCase();
  const shown = leads.filter((l) => (!dest || l.destination === dest) && (!type || l.tripType === type) && (!month || monthOf(l.travelDates) === month) && (!who || (who === "none" ? !l.ownerId : l.ownerId === who)) && (!needle || `${l.name} ${l.destination ?? ""} ${l.tripType ?? ""} ${l.travelDates ?? ""}`.toLowerCase().includes(needle)));
  const lost = shown.filter((l) => l.stage === "LOST");
  const columns: Stage[] = showLost ? [...BOARD_STAGES, "LOST"] : [...BOARD_STAGES];
  const all = (label: string, values: string[]) => [{ value: "", label }, ...values.map((v) => ({ value: v, label: v }))];

  return (
    <>
      <PageHeader title={t("Leads")} subtitle={t("Every enquiry Zeen qualified, from first message to booked. Drag a card to move it.")} actions={<Segmented aria-label={t("View")} value={view} onChange={setView} options={[{ value: "board", label: "Board" }, { value: "list", label: "List" }]} />} />
      <div className="mb-[18px] flex items-center gap-2">
        <Select variant="pill" aria-label={t("Destination")} className="h-[38px]!" value={dest} onChange={setDest} options={all("All destinations", uniq(leads.map((l) => l.destination)))} />
        <Select variant="pill" aria-label={t("Trip type")} className="h-[38px]!" value={type} onChange={setType} options={all("All trip types", uniq(leads.map((l) => l.tripType)))} />
        <Select variant="pill" aria-label={t("Travel month")} className="h-[38px]!" value={month} onChange={setMonth} options={all("Any month", MONTHS)} />
        <Select variant="pill" aria-label={t("Owner")} className="h-[38px]!" value={who} onChange={setWho} options={[{ value: "", label: "Everyone" }, { value: meId, label: "Me" }, ...team.filter((m) => m.userId !== meId).map((m) => ({ value: m.userId, label: m.name })), { value: "none", label: "No owner" }]} />
        <span className="flex-1" />
        <div className="relative w-[240px] shrink-0">
          <span className="absolute left-[13px] top-3 text-mist"><ZIcon name="search" size={16} /></span>
          <Input aria-label={t("Search leads")} placeholder={t("Search leads")} value={q} onChange={(e) => setQ(e.target.value)} className="h-10! pl-[38px]! text-[14px]!" />
        </div>
      </div>

      {view === "board" ? (
        <DndContext id={dndId} sensors={sensors} onDragEnd={onDragEnd}>
          <div className={cx("grid items-start gap-3", showLost ? "grid-cols-6" : "grid-cols-5")}>
            {columns.map((stage) => (
              <Column key={stage} stage={stage} cards={shown.filter((l) => l.stage === stage)} agencyId={agencyId} currency={currency} onAdd={() => setAdding(stage)} />
            ))}
          </div>
        </DndContext>
      ) : (
        <Card className="overflow-hidden">
          <div className="grid grid-cols-[minmax(0,1.4fr)_minmax(0,1.2fr)_minmax(0,1fr)_100px_170px_110px_150px] gap-3 px-5 py-3 font-mono text-[10.5px] uppercase tracking-[0.12em] text-dim">
            <span>{t("Customer")}</span><span>{t("Trip")}</span><span>{t("Dates")}</span><span>{t("Value")}</span><span>{t("Stage")}</span><span>{t("Owner")}</span><span>{t("Next")}</span>
          </div>
          {shown.filter((l) => showLost || l.stage !== "LOST").map((l) => (
            <div key={l.id} className="grid grid-cols-[minmax(0,1.4fr)_minmax(0,1.2fr)_minmax(0,1fr)_100px_170px_110px_150px] items-center gap-3 border-t border-[rgba(255,255,255,0.06)] px-5 py-3 text-[14px]">
              <Link href={`/zeen/${agencyId}/inbox?c=${l.conversationId}`} className="truncate text-frost no-underline">{l.name}</Link>
              <span className="truncate text-soft">{[l.destination, l.tripType].filter(Boolean).join(" · ") || "–"}</span>
              <span className="truncate text-mist">{[l.travelDates, people(t, l.travelers)].filter(Boolean).join(" · ") || "–"}</span>
              <span className="text-mint-text">{l.value === null ? <span className="text-dim">–</span> : formatMoney(l.value, currency)}</span>
              <Select aria-label={`Stage of ${l.name}`} className="h-9! text-[13px]!" value={l.stage} onChange={(s) => move(l.id, s)} options={STAGES.map((s) => ({ value: s, label: STAGE_META[s].label }))} />
              <span className="truncate text-mist">{team.find((m) => m.userId === l.ownerId)?.name.split(" ")[0] ?? "–"}</span>
              <span className="truncate text-[12.5px]" style={{ color: l.flag?.color }}>{l.flag?.text ?? ""}</span>
            </div>
          ))}
          {shown.length === 0 && <div className="border-t border-[rgba(255,255,255,0.06)] px-5 py-8 text-center text-[14px] text-mist">{leads.length === 0 ? t("No leads yet.") : t("No lead matches.")}</div>}
        </Card>
      )}

      <div className="mt-[14px] flex justify-between text-[13px] text-dim">
        <span>
          {leads.some((l) => l.stage === "LOST") ? (
            <>
              {t("Lost (")}{lost.length}) {showLost ? t("shown") : t("hidden")} · <button type="button" onClick={() => setShowLost(!showLost)} className="cursor-pointer text-cyan-text">{showLost ? t("hide") : t("show")}</button>
            </>
          ) : leads.length === 0 ? t("Zeen adds a lead as soon as a customer shares trip details. You can also add one yourself.") : ""}
        </span>
        {view === "list" && <button type="button" onClick={() => setAdding("NEW")} className="cursor-pointer text-cyan-text">{t("+ Add lead")}</button>}
      </div>

      {adding && <AddLead agencyId={agencyId} stage={adding} currency={currency} onClose={() => setAdding(null)} onAdded={() => { setAdding(null); router.refresh(); }} />}
      {toast && (
        <div role="alert" className="fixed bottom-6 right-6 z-50 flex max-w-[420px] items-start gap-3 rounded-2xl border border-[rgba(255,155,176,0.4)] bg-popover px-4 py-3 text-[13.5px] text-soft shadow-[0_24px_60px_rgba(0,0,0,0.65)]">
          <ZIcon name="info" size={18} className="shrink-0 text-ember-text" />
          <span>{toast}</span>
          <button type="button" aria-label={t("Dismiss")} onClick={() => setToast("")} className="cursor-pointer text-dim"><ZIcon name="x" size={14} /></button>
        </div>
      )}
    </>
  );
}

function Column({ stage, cards, agencyId, currency, onAdd }: { stage: Stage; cards: LeadCard[]; agencyId: string; currency: Currency; onAdd: () => void }) {
  const t = useT();
  const { setNodeRef, isOver } = useDroppable({ id: stage });
  const meta = STAGE_META[stage];
  return (
    <section ref={setNodeRef} aria-label={meta.label} className={cx("flex min-w-0 flex-col gap-[10px] rounded-[20px] border bg-[rgba(255,255,255,0.02)] p-3", isOver ? "border-[rgba(92,200,255,0.5)]" : "border-[rgba(255,255,255,0.06)]")}>
      <div className="flex items-center gap-2 px-[2px] pb-[6px] pt-[2px]">
        <span className="size-2 shrink-0 rounded-[4px]" style={{ background: meta.color, boxShadow: `0 0 8px ${meta.color}` }} />
        <h2 className="m-0 truncate text-[14px] font-semibold">{t(meta.label)}</h2>
        <span className="font-mono text-[11.5px] text-dim">{cards.length}</span>
      </div>
      <div className="mx-[2px] mb-1 mt-[-6px] font-mono text-[11.5px] text-dim">{formatMoney(sumValue(cards), currency)}</div>
      {cards.map((c) => <CardTile key={c.id} lead={c} agencyId={agencyId} currency={currency} />)}
      {stage !== "LOST" && (
        <button type="button" onClick={onAdd} className="h-9 cursor-pointer rounded-xl border border-dashed border-[rgba(255,255,255,0.14)] text-[13px] text-dim hover:text-frost focus-visible:outline-2 focus-visible:outline-cyan">{t("+ Add lead")}</button>
      )}
    </section>
  );
}

function CardTile({ lead: l, agencyId, currency }: { lead: LeadCard; agencyId: string; currency: Currency }) {
  const t = useT();
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({ id: l.id });
  return (
    <article
      ref={setNodeRef}
      {...attributes}
      {...listeners}
      aria-label={`${l.name}, ${STAGE_META[l.stage].label}`}
      style={transform ? { transform: `translate3d(${transform.x}px, ${transform.y}px, 0)` } : undefined}
      className={cx("cursor-grab touch-none rounded-2xl border border-[rgba(255,255,255,0.09)] bg-[#0F1017] px-[14px] py-[13px] shadow-[0_6px_18px_rgba(0,0,0,0.3)] focus-visible:outline-2 focus-visible:outline-cyan", isDragging && "relative z-40 cursor-grabbing opacity-90")}
    >
      <div className="flex items-center gap-2">
        <Avatar size={24} className="text-[9px]" style={{ background: l.color }}>{l.name.charAt(0).toUpperCase()}</Avatar>
        <Link href={`/zeen/${agencyId}/inbox?c=${l.conversationId}`} className="min-w-0 flex-1 truncate text-[14px] font-semibold text-frost no-underline" draggable={false}>{l.name}</Link>
      </div>
      <div className="mt-[9px] truncate text-[13.5px]">{l.destination ?? <span className="text-dim">{t("Destination not shared")}</span>}{l.tripType && <span className="text-dim"> · {l.tripType}</span>}</div>
      <div className="mt-1 truncate font-mono text-[11.5px] text-mist">{[l.travelDates, people(t, l.travelers)].filter(Boolean).join(" · ") || t("Dates not shared")}</div>
      <div className="mt-2 text-[16px] font-semibold text-mint-text">
        {l.value !== null ? formatMoney(l.value, currency) : <span className="text-[13px] font-normal text-dim">{l.budget !== null ? `Budget ${formatMoney(l.budget, currency)}` : t("No value yet")}</span>}
      </div>
      {l.flag && (
        <div className="mt-[10px] flex items-center gap-[6px] text-[12px]" style={{ color: l.flag.color }}>
          <ZIcon name={FLAG_ICON[l.flag.kind]} size={13} />
          {l.flag.text}
        </div>
      )}
    </article>
  );
}

function AddLead({ agencyId, stage, currency, onClose, onAdded }: { agencyId: string; stage: Stage; currency: Currency; onClose: () => void; onAdded: () => void }) {
  const t = useT();
  const [f, setF] = useState<NewLead>({ name: "", phone: "", destination: "", tripType: "", travelDates: "", travelers: "", value: "", stage });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const upd = (patch: Partial<NewLead>) => setF((x) => ({ ...x, ...patch }));
  async function save() {
    setBusy(true);
    setError("");
    const r = await addLeadAction(agencyId, f);
    setBusy(false);
    if (!r.ok) return setError(r.error);
    onAdded();
  }
  return (
    <Modal open onOpenChange={(o) => !o && onClose()} title={t("Add lead")} description={t("For someone you heard from outside the chat. If they message your number, it lands on this lead.")} width={560}>
      <form onSubmit={(e) => { e.preventDefault(); void save(); }} className="flex flex-col gap-[14px]">
        <div className="grid grid-cols-2 gap-[14px]">
          <Field label={t("Name")}>{(id) => <Input id={id} value={f.name} onChange={(e) => upd({ name: e.target.value })} />}</Field>
          <Field label={t("WhatsApp number")}>{(id) => <Input id={id} inputMode="tel" placeholder="+44 7700 900123" value={f.phone} onChange={(e) => upd({ phone: e.target.value })} />}</Field>
          <Field label={t("Destination")}>{(id) => <Input id={id} value={f.destination} onChange={(e) => upd({ destination: e.target.value })} />}</Field>
          <Field label={t("Trip type")}>{(id) => <Input id={id} placeholder={t("Beach, Ski, Umrah...")} value={f.tripType} onChange={(e) => upd({ tripType: e.target.value })} />}</Field>
          <Field label={t("Travel dates")}>{(id) => <Input id={id} placeholder={t("14 Jun 2027")} value={f.travelDates} onChange={(e) => upd({ travelDates: e.target.value })} />}</Field>
          <Field label={t("Travellers")}>{(id) => <Input id={id} inputMode="numeric" value={f.travelers} onChange={(e) => upd({ travelers: e.target.value })} />}</Field>
          <Field label={t("Value")}>{(id) => <MoneyInput id={id} symbol={symbolFor(currency)} value={f.value} onChange={(e) => upd({ value: e.target.value })} />}</Field>
          <Field label={t("Stage")}>{(id) => <Select id={id} value={f.stage} onChange={(s) => upd({ stage: s })} options={BOARD_STAGES.map((s) => ({ value: s as Stage, label: STAGE_META[s].label }))} />}</Field>
        </div>
        {error && <div role="alert" className="text-[13px] text-ember-text">{t(error)}</div>}
        <div className="flex justify-end gap-2">
          <GhostButton onClick={onClose}>{t("Cancel")}</GhostButton>
          <PrimaryButton type="submit" disabled={busy}>{busy ? t("Adding...") : t("Add lead")}</PrimaryButton>
        </div>
      </form>
    </Modal>
  );
}
