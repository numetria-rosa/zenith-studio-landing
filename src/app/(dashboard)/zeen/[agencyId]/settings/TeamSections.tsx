"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Avatar, Field, GhostButton, GlassButton, Hint, Input, Pill, PrimaryButton, ZIcon } from "@/components/zeen";
import { ConfirmRemove } from "@/components/zeen/kb/parts";
import { Modal } from "@/components/wa/ConfirmDialog";
import { addOccasionAction, inviteTeammateAction, removeOccasionAction, removeTeammateAction, saveMyAlertsAction } from "./actions";
import { Section } from "./parts";
import { useT } from "@/components/wa/i18n";

export type Person = { userId: string; name: string; email: string; initial: string; color: string; owner: boolean; alertPhone: string | null; alertsOn: boolean };
export type OccasionRow = { id: string; name: string; label: string };

/** Who is on the team. The owner invites and removes; each person switches their own WhatsApp alerts on or off. */
export function TeamSection({ agencyId, team, meId, isOwner, seats }: { agencyId: string; team: Person[]; meId: string; isOwner: boolean; seats: number }) {
  const t = useT();
  const router = useRouter();
  const [inviting, setInviting] = useState(false);
  const [alerts, setAlerts] = useState<Person | null>(null);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const full = team.length >= seats;
  return (
    <Section id="team" intro="Who can see the inbox and take chats.">
      {team.map((p) => (
        <div key={p.userId} className="flex items-center gap-3 border-t border-[rgba(255,255,255,0.06)] py-[11px]">
          <Avatar size={34} className="text-[13px]" style={{ background: p.color }}>{p.initial}</Avatar>
          <div className="min-w-0 flex-1">
            <div className="truncate text-[14.5px]">{p.name}</div>
            <div className="truncate text-[12.5px] text-dim">{p.email}{p.alertsOn ? t(" · WhatsApp alerts on") : ""}</div>
          </div>
          {p.userId === meId && <GhostButton onClick={() => setAlerts(p)}><ZIcon name="phoneBubble" size={14} />{t("My alerts")}</GhostButton>}
          {isOwner && !p.owner && <ConfirmRemove title={`Remove ${p.name}?`} description={t("They lose access to this agency straight away. Their open chats and leads become unassigned.")} onConfirm={async () => { const r = await removeTeammateAction(agencyId, p.userId); if (!r.ok) setError(r.error); else router.refresh(); }} />}
          <Pill color="#C9CCD4">{p.owner ? t("Owner") : t("Agent")}</Pill>
        </div>
      ))}
      {isOwner && (
        <div className="mt-3 flex items-center gap-3">
          <GlassButton disabled={full} onClick={() => { setNotice(""); setInviting(true); }}><ZIcon name="plus" size={15} />{t("Invite teammate")}</GlassButton>
          <span className="text-[13px] text-dim">{team.length} {t("of")} {seats} {t("seats used")}</span>
        </div>
      )}
      {notice && <div role="status" className="mt-3 text-[13.5px] text-mint-text">{notice}</div>}
      {error && <div role="alert" className="mt-3 text-[13.5px] text-ember-text">{t(error)}</div>}
      <Hint>{t("Hand-off alerts go by email, and by WhatsApp to anyone who switches on their own alerts. For WhatsApp, your WhatsApp account needs an approved Utility template named zeen_team_alert (English) with two blanks: the customer, then your agency. Meta bills those messages to your account.")}</Hint>
      {inviting && <Invite agencyId={agencyId} onClose={() => setInviting(false)} onDone={(m) => { setInviting(false); setNotice(m); router.refresh(); }} />}
      {alerts && <MyAlerts agencyId={agencyId} person={alerts} onClose={() => setAlerts(null)} onSaved={() => { setAlerts(null); router.refresh(); }} />}
    </Section>
  );
}

function Invite({ agencyId, onClose, onDone }: { agencyId: string; onClose: () => void; onDone: (message: string) => void }) {
  const t = useT();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  return (
    <Modal open onOpenChange={(o) => !o && onClose()} title={t("Invite teammate")} description={t("They can see the inbox, leads and knowledge base, and take chats. Only you can change settings, the team and billing.")} width={460}>
      <form onSubmit={(e) => { e.preventDefault(); start(async () => { const r = await inviteTeammateAction(agencyId, name, email); if (!r.ok) setError(r.error); else onDone(r.message); }); }} className="flex flex-col gap-[14px]">
        <Field label={t("Name")}>{(id) => <Input id={id} value={name} onChange={(e) => setName(e.target.value)} />}</Field>
        <Field label={t("Email")}>{(id) => <Input id={id} type="email" value={email} onChange={(e) => setEmail(e.target.value)} />}</Field>
        {error && <div role="alert" className="text-[13px] text-ember-text">{t(error)}</div>}
        <div className="flex justify-end gap-2">
          <GhostButton onClick={onClose}>{t("Cancel")}</GhostButton>
          <PrimaryButton type="submit" disabled={pending}>{pending ? t("Inviting...") : t("Send invite")}</PrimaryButton>
        </div>
      </form>
    </Modal>
  );
}

function MyAlerts({ agencyId, person, onClose, onSaved }: { agencyId: string; person: Person; onClose: () => void; onSaved: () => void }) {
  const t = useT();
  const [phone, setPhone] = useState(person.alertPhone ? `+${person.alertPhone}` : "");
  const [agreed, setAgreed] = useState(person.alertsOn);
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  return (
    <Modal open onOpenChange={(o) => !o && onClose()} title={t("My WhatsApp alerts")} description={t("Get a WhatsApp message from the agency's number when a chat needs you.")} width={460}>
      <form onSubmit={(e) => { e.preventDefault(); start(async () => { const r = await saveMyAlertsAction(agencyId, phone, agreed); if (!r.ok) setError(r.error); else onSaved(); }); }} className="flex flex-col gap-[14px]">
        <Field label={t("My WhatsApp number")}>{(id) => <Input id={id} inputMode="tel" placeholder="+44 7700 900123" value={phone} onChange={(e) => setPhone(e.target.value)} />}</Field>
        <label className="flex cursor-pointer items-start gap-3 text-[13.5px] leading-[1.5] text-soft">
          <input type="checkbox" className="mt-[3px] size-4 shrink-0 accent-mint" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} />
          {t("This is my number and I agree to receive hand-off alerts on it. I can switch them off here at any time.")}
        </label>
        {error && <div role="alert" className="text-[13px] text-ember-text">{t(error)}</div>}
        <div className="flex justify-end gap-2">
          <GhostButton onClick={onClose}>{t("Cancel")}</GhostButton>
          <PrimaryButton type="submit" disabled={pending}>{pending ? t("Saving...") : t("Save")}</PrimaryButton>
        </div>
      </form>
    </Modal>
  );
}

/** The agency's own dates (half-terms, festivals, holidays), so Zeen can match "at half-term" to the right trips. */
export function OccasionsSection({ agencyId, occasions }: { agencyId: string; occasions: OccasionRow[] }) {
  const t = useT();
  const router = useRouter();
  const [form, setForm] = useState({ name: "", start: "", end: "" });
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const upd = (patch: Partial<typeof form>) => setForm((f) => ({ ...f, ...patch }));
  const add = () =>
    start(async () => {
      setError("");
      const r = await addOccasionAction(agencyId, form.name, form.start, form.end);
      if (!r.ok) return setError(r.error);
      setForm({ name: "", start: "", end: "" });
      router.refresh();
    });
  return (
    <Section id="occasions" intro="Your own dates, such as half-terms and holidays. Zeen uses them to match what a customer asks for to your trip dates. They save as soon as you add them.">
      {occasions.length === 0 && <div className="border-t border-[rgba(255,255,255,0.06)] py-3 text-[13.5px] text-dim">{t("No occasions yet. Zeen never states the dates of an occasion that isn’t listed here.")}</div>}
      {occasions.map((o) => (
        <div key={o.id} className="flex items-center gap-3 border-t border-[rgba(255,255,255,0.06)] py-2">
          <span className="min-w-0 flex-1 truncate text-[14.5px]">{o.name}</span>
          <span className="text-[13px] text-mist">{o.label}</span>
          <ConfirmRemove title={`Remove ${o.name}?`} description={t("Zeen stops using these dates.")} onConfirm={async () => { await removeOccasionAction(agencyId, o.id); router.refresh(); }} />
        </div>
      ))}
      <div className="mt-3 grid grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_minmax(0,1fr)_auto] items-end gap-[10px]">
        <Field label={t("Name")}>{(id) => <Input id={id} maxLength={60} placeholder={t("October half-term 2027")} value={form.name} onChange={(e) => upd({ name: e.target.value })} />}</Field>
        <Field label={t("First day")}>{(id) => <Input id={id} type="date" style={{ colorScheme: "dark" }} value={form.start} onChange={(e) => upd({ start: e.target.value })} />}</Field>
        <Field label={t("Last day (optional)")}>{(id) => <Input id={id} type="date" style={{ colorScheme: "dark" }} value={form.end} onChange={(e) => upd({ end: e.target.value })} />}</Field>
        <GlassButton disabled={pending} className="h-[46px]!" onClick={add}><ZIcon name="plus" size={15} />{t("Add")}</GlassButton>
      </div>
      {error && <div role="alert" className="mt-2 text-[13px] text-ember-text">{t(error)}</div>}
    </Section>
  );
}
