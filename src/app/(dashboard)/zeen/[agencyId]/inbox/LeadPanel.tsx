"use client";

import { useState } from "react";
import { Field, GhostButton, GlassButton, Input, MonoLabel, MoneyInput, PrimaryButton, Select, ZIcon, cx } from "@/components/zeen";
import { ConfirmRemove } from "@/components/zeen/kb/parts";
import { Modal } from "@/components/wa/ConfirmDialog";
import { formatMoney, parseMoney, symbolFor, type Currency } from "@/lib/zeen/kb/money";
import { STAGES, STAGE_META, type Stage } from "@/lib/zeen/leads";
import type { Teammate } from "@/lib/zeen/crm";
import { setLeadStageAction, updateLeadAction } from "../leads/actions";
import { deleteCustomerAction, setMarketingConsentAction } from "./actions";

export type PanelLead = { id: string; stage: Stage; value: number | null; ownerId: string | null; followUpAt: string | null; followUpLabel: string | null };

type Props = {
  agencyId: string;
  contactId: string;
  lead: PanelLead | null;
  team: Teammate[];
  currency: Currency;
  pastTrips: string[];
  language: string;
  marketing: boolean;
  optedOut: boolean;
  exportHref: string;
  isOwner: boolean;
  onQuote: () => void;
  onPayment: () => void;
  onChanged: () => void;
  onDeleted: () => void;
};

const ROW = "flex justify-between gap-3 border-t border-[rgba(255,255,255,0.06)] py-[9px] text-[13.5px]";

/** The right-hand panel: where the sale is, who the customer is, and the two money actions. */
export function LeadPanel(p: Props) {
  const [error, setError] = useState("");
  const [editing, setEditing] = useState(false);
  const act = async (run: () => Promise<{ ok: true } | { ok: false; error: string }>) => {
    setError("");
    const r = await run();
    if (!r.ok) setError(r.error);
    else p.onChanged();
  };
  const owner = p.team.find((m) => m.userId === p.lead?.ownerId);

  return (
    <aside className="box-border flex w-[280px] shrink-0 flex-col gap-4 overflow-y-auto border-l border-[rgba(255,255,255,0.07)] p-[18px]">
      <div>
        <MonoLabel className="mb-2 text-[10.5px]!">Lead</MonoLabel>
        {p.lead ? (
          <>
            <Select aria-label="Lead stage" className="h-[42px]! text-[14px]!" value={p.lead.stage} onChange={(stage) => act(() => setLeadStageAction(p.agencyId, p.lead!.id, stage))} options={STAGES.map((s) => ({ value: s, label: <span className="flex items-center gap-2"><span className="size-2 rounded-[4px]" style={{ background: STAGE_META[s].color }} />{STAGE_META[s].label}</span> }))} />
            <div className={cx(ROW, "mt-1")}><span className="text-mist">Value</span><span>{p.lead.value === null ? <span className="text-dim">Not set</span> : formatMoney(p.lead.value, p.currency)}</span></div>
            <div className={ROW}><span className="text-mist">Owner</span><span>{owner?.name ?? <span className="text-dim">Nobody yet</span>}</span></div>
            <div className={ROW}><span className="text-mist">Follow up</span><span className={p.lead.followUpLabel ? "text-amber" : "text-dim"}>{p.lead.followUpLabel ?? "Not set"}</span></div>
            <GhostButton className="ml-[-10px]" onClick={() => setEditing(true)}>Edit value, owner, follow-up</GhostButton>
            {editing && <EditLead {...p} lead={p.lead} onClose={() => setEditing(false)} />}
          </>
        ) : (
          <div className="text-[13.5px] text-dim">Zeen creates the lead as soon as the customer shares trip details.</div>
        )}
      </div>
      <div>
        <MonoLabel className="mb-2 text-[10.5px]!">Customer</MonoLabel>
        <div className={ROW}><span className="text-mist">Past trips</span><span className="text-right">{p.pastTrips.length ? p.pastTrips.join(", ") : <span className="text-dim">None here yet</span>}</span></div>
        <div className={ROW}><span className="text-mist">Language</span><span>{p.language}</span></div>
        <div className={ROW}>
          <span className="text-mist">Marketing</span>
          {p.optedOut ? <span className="text-ember-text">Sent STOP</span> : <span className={p.marketing ? "text-mint-text" : "text-dim"}>{p.marketing ? "Opted in" : "No consent recorded"}</span>}
        </div>
        {!p.optedOut && <GhostButton className="ml-[-10px]" onClick={() => act(() => setMarketingConsentAction(p.agencyId, p.contactId, !p.marketing))}>{p.marketing ? "Remove consent" : "They agreed to offers"}</GhostButton>}
        <div className="mt-1 flex items-center gap-1">
          <a href={p.exportHref} className="inline-flex h-[34px] items-center gap-[7px] rounded-[10px] px-[10px] text-[13px] text-dim no-underline hover:text-frost" style={{ marginLeft: -10 }}><ZIcon name="download" size={14} />Export data</a>
          {p.isOwner && <ConfirmRemove label="Delete data" title="Delete all data for this customer?" description="Every message, lead and note held on this person is permanently deleted. This can't be undone." onConfirm={async () => { const r = await deleteCustomerAction(p.agencyId, p.contactId); if (!r.ok) setError(r.error); else p.onDeleted(); }} />}
        </div>
      </div>
      {error && <div role="alert" className="text-[12.5px] text-ember-text">{error}</div>}
      <div className="mt-auto flex flex-col gap-2">
        <PrimaryButton className="w-full" onClick={p.onQuote}><ZIcon name="quote" size={16} strokeWidth={2} />Build a quote</PrimaryButton>
        <GlassButton className="w-full" onClick={p.onPayment}><ZIcon name="link" size={16} />Send payment link</GlassButton>
      </div>
    </aside>
  );
}

function EditLead({ agencyId, lead, team, currency, onClose, onChanged }: Props & { lead: PanelLead; onClose: () => void }) {
  const [value, setValue] = useState(lead.value === null ? "" : String(lead.value));
  const [owner, setOwner] = useState(lead.ownerId ?? "");
  const [follow, setFollow] = useState(lead.followUpAt ?? "");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function save() {
    setBusy(true);
    const r = await updateLeadAction(agencyId, lead.id, { value: value.trim() === "" ? null : (parseMoney(value) ?? -1), ownerId: owner || null, followUpAt: follow ? new Date(follow).toISOString() : null });
    setBusy(false);
    if (!r.ok) return setError(r.error);
    onChanged();
    onClose();
  }
  return (
    <Modal open onOpenChange={(o) => !o && onClose()} title="Lead details" width={440}>
      <div className="flex flex-col gap-[14px]">
        <Field label="Value">{(id) => <MoneyInput id={id} symbol={symbolFor(currency)} value={value} onChange={(e) => setValue(e.target.value)} />}</Field>
        <Field label="Owner">{(id) => <Select id={id} value={owner} onChange={setOwner} options={[{ value: "", label: "Nobody yet" }, ...team.map((m) => ({ value: m.userId, label: m.name }))]} />}</Field>
        <Field label="Follow up">{(id) => <Input id={id} type="datetime-local" value={follow ? toLocalInput(follow) : ""} onChange={(e) => setFollow(e.target.value)} style={{ colorScheme: "dark" }} />}</Field>
        {error && <div role="alert" className="text-[13px] text-ember-text">{error}</div>}
        <div className="flex justify-end gap-2">
          <GhostButton onClick={onClose}>Cancel</GhostButton>
          <PrimaryButton disabled={busy} onClick={save}>{busy ? "Saving..." : "Save"}</PrimaryButton>
        </div>
      </div>
    </Modal>
  );
}

/** The value a datetime-local box wants ("2027-03-10T14:00", in the browser's time), from a saved time or what was just typed. */
function toLocalInput(v: string): string {
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(v)) return v;
  const d = new Date(v);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
