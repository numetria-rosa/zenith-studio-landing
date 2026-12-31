"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition, type ReactNode } from "react";
import { Avatar, Field, GhostButton, GlassButton, Hint, Input, PageHeader, Pill, PrimaryButton, Segmented, Select, Toggle, ZIcon, cx } from "@/components/zeen";
import { ConfirmRemove } from "@/components/zeen/kb/parts";
import { Modal } from "@/components/wa/ConfirmDialog";
import { LANGUAGE_NAMES } from "@/lib/whatsapp-umrah/agent/persona";
import { LANGUAGES, type Language } from "@/lib/whatsapp-umrah/agent/types";
import { formatMoney, symbolFor, type Currency } from "@/lib/zeen/kb/money";
import { zeenPlan } from "@/lib/zeen/plans";
import { DAYS, RETENTION_CHOICES, hoursSummary, type Days, type SettingsState } from "@/lib/zeen/settings";
import type { ZeenBilling } from "@/lib/zeen/billing";
import { buyRepliesAction, cancelPlanAction, saveSettingsAction, upgradePlanAction, type CheckoutResult } from "./actions";
import { SECTIONS, Section, type SectionId } from "./parts";
import { OccasionsSection, TeamSection, type OccasionRow, type Person } from "./TeamSections";
import { useLocale, useT, useTr } from "@/components/wa/i18n";

export type SettingsProps = {
  agencyId: string;
  meId: string;
  isOwner: boolean;
  initial: SettingsState;
  currency: Currency;
  timezones: { id: string; label: string }[];
  team: Person[];
  occasions: OccasionRow[];
  /** The WhatsApp number card, built on the server (connecting a number needs server data). */
  whatsapp: ReactNode;
  usage: { used: number; cap: number; planCap: number };
  billing: ZeenBilling | null;
  seats: number;
};

const PRO = zeenPlan("GROWTH");
const PRO_ADDS = `Agency Pro: ${PRO.replies.toLocaleString("en-GB")} replies, ${PRO.seats} seats, ${PRO.catalogue} live trips and packages, and Smart import with AI.`;

const ROW = "flex items-start gap-[14px] border-t border-[rgba(255,255,255,0.06)] py-3";

function SwitchRow({ label, title, note, checked, onChange, locked, children }: { label: string; title: ReactNode; note?: ReactNode; checked: boolean; onChange?: (v: boolean) => void; locked?: boolean; children?: ReactNode }) {
  const tr = useTr();
  return (
    <div className={ROW}>
      <Toggle aria-label={label} checked={checked} disabled={locked} onChange={onChange ?? (() => {})} />
      <div className="min-w-0 flex-1">
        <div className="text-[14.5px]">{tr(title)}</div>
        {note && <div className="mt-[2px] text-[12.5px] text-dim">{tr(note)}</div>}
      </div>
      {children}
    </div>
  );
}

export function SettingsView(p: SettingsProps) {
  const t = useT();
  const locale = useLocale();
  const languageName = (l: Language) => { const n = new Intl.DisplayNames([locale], { type: "language" }).of(l) ?? LANGUAGE_NAMES[l]; return n.charAt(0).toLocaleUpperCase(locale) + n.slice(1); };
  const router = useRouter();
  const [saved, setSaved] = useState(p.initial);
  const [s, setS] = useState(p.initial);
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);
  const [editingHours, setEditingHours] = useState(false);
  const [pending, start] = useTransition();
  const [leaving, setLeaving] = useState(false);
  // Off to Whop's checkout. The button stays disabled while the browser leaves.
  const checkout = async (action: (agencyId: string) => Promise<CheckoutResult>) => {
    setLeaving(true);
    const r = await action(p.agencyId);
    if (r.ok) window.location.assign(r.url);
    else { setLeaving(false); setError(r.error); }
  };
  const [active, setActive] = useState<SectionId>("agency");
  const set = (patch: Partial<SettingsState>) => { setDone(false); setError(""); setS((x) => ({ ...x, ...patch })); };
  const dirty = JSON.stringify(s) !== JSON.stringify(saved);

  // Leaving with unsaved changes asks first.
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  // The side menu follows the section being read.
  useEffect(() => {
    const seen = new IntersectionObserver(
      (entries) => {
        const top = entries.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];
        if (top) setActive(top.target.id as SectionId);
      },
      { rootMargin: "0px 0px -65% 0px" },
    );
    for (const x of SECTIONS) { const el = document.getElementById(x.id); if (el) seen.observe(el); }
    return () => seen.disconnect();
  }, []);

  const save = () =>
    start(async () => {
      const sending = s;
      const r = await saveSettingsAction(p.agencyId, sending);
      if (!r.ok) return setError(r.error);
      setSaved(sending);
      setDone(true);
      router.refresh();
    });

  const percent = p.usage.cap > 0 ? Math.min(100, Math.round((p.usage.used / p.usage.cap) * 100)) : 0;
  const symbol = symbolFor(p.currency);
  const number = (v: string) => Number(v.replace(/[^\d]/g, "")) || 0;
  const owned = { disabled: !p.isOwner, className: "m-0 min-w-0 border-0 p-0" };

  return (
    <div>
      <PageHeader title={t("Settings")} subtitle={t("How Zeen sounds, when to hand over, and who on your team gets each chat.")} />
      <div className="grid grid-cols-[190px_minmax(0,1fr)] items-start gap-[26px]">
        <nav aria-label={t("Settings sections")} className="sticky top-6 flex flex-col gap-[2px]">
          {SECTIONS.map((x) => (
            <a key={x.id} href={`#${x.id}`} aria-current={active === x.id ? "true" : undefined} onClick={() => setActive(x.id)} className={cx("flex h-[38px] items-center gap-3 rounded-xl px-3 text-[14px] no-underline focus-visible:outline-2 focus-visible:outline-cyan", active === x.id ? "bg-[rgba(92,200,255,0.07)] text-frost shadow-[inset_0_0_0_1px_rgba(92,200,255,0.30)]" : "text-mist hover:text-frost")}>
              <ZIcon name={x.icon} size={16} />
              {t(x.label)}
            </a>
          ))}
        </nav>

        <div className="flex min-w-0 flex-col gap-4">
          {!p.isOwner && <div className="rounded-[18px] border border-[rgba(255,210,122,0.35)] bg-[rgba(255,210,122,0.07)] px-[18px] py-3 text-[13.5px] text-soft">{t("Only the owner can change these settings. You can still switch on your own alerts and keep the occasions calendar.")}</div>}

          <fieldset {...owned}>
            <Section id="agency" intro="The business Zeen speaks for.">
              <Field className="max-w-[420px]" label={t("Agency name")} hint={t("Used in Zeen's introduction and sign-off, quotes, payment messages, team alerts and invite emails. It doesn't change the name WhatsApp shows for your number: that is set in Meta.")}>
                {(id) => <Input id={id} maxLength={80} autoComplete="organization" value={s.agencyName} onChange={(e) => set({ agencyName: e.target.value })} />}
              </Field>
              <Hint>
                {t("Zeen answers questions about your agency from your knowledge base: about us, opening hours and contact, payment methods and financial protection.")}{" "}
                <Link href={`/zeen/${p.agencyId}/kb?tab=info`} className="text-cyan-text">{t("Edit those cards")}</Link>
              </Hint>
            </Section>
          </fieldset>

          <fieldset {...owned}>
            <Section id="agent" intro="Who customers talk to.">
              <div className="grid grid-cols-3 gap-[14px]">
                <Field label={t("Agent name")}>{(id) => <Input id={id} value="Zeen" readOnly title={t("Your customers always meet Zeen")} />}</Field>
                <div>
                  <div className="mb-2 text-[13.5px] text-soft">{t("Tone")}</div>
                  <Segmented aria-label={t("Tone")} className="w-full! rounded-[14px]! [&>button]:flex-1" value={s.tone} onChange={(tone) => set({ tone })} options={[{ value: "WARM", label: "Warm" }, { value: "FORMAL", label: "Formal" }]} />
                </div>
                <div>
                  <div className="mb-2 text-[13.5px] text-soft">{t("Sign-off")}</div>
                  <div className="flex h-[46px] items-center gap-3 rounded-[14px] border border-[rgba(255,255,255,0.12)] bg-[rgba(255,255,255,0.04)] px-[14px]">
                    <span className={cx("min-w-0 flex-1 truncate text-[15px]", !s.signOff && "text-dim line-through")}>{t("Zeen,")} {s.agencyName}</span>
                    <Toggle aria-label={t("Add the sign-off to replies")} checked={s.signOff} onChange={(signOff) => set({ signOff })} />
                  </div>
                </div>
              </div>
            </Section>
          </fieldset>

          <fieldset {...owned}>
            <Section id="languages" intro="Zeen replies in the customer's language when it's ticked. Otherwise the chat goes to your team.">
              <div className="flex flex-wrap gap-2">
                {LANGUAGES.map((l) => {
                  const on = s.languages.includes(l);
                  return (
                    <button key={l} type="button" aria-pressed={on} onClick={() => set({ languages: on ? s.languages.filter((x) => x !== l) : [...s.languages, l] })} className={cx("inline-flex h-10 cursor-pointer items-center gap-2 rounded-xl border px-[14px] text-[14px] focus-visible:outline-2 focus-visible:outline-cyan", on ? "border-[rgba(61,220,151,0.45)] bg-[rgba(61,220,151,0.08)]" : "border-[rgba(255,255,255,0.10)] bg-[rgba(255,255,255,0.02)] text-mist")}>
                      <ZIcon name={on ? "check" : "plus"} size={14} className={on ? "text-mint-text" : undefined} />
                      {languageName(l)}
                    </button>
                  );
                })}
              </div>
            </Section>
          </fieldset>

          <fieldset {...owned}>
            <Section id="hours" intro="When Zeen answers, and what happens to handoffs at night.">
              <SwitchRow label={t("Open 24/7")} title={t("Open 24/7")} checked={s.open247} onChange={(open247) => set({ open247 })} note={s.open247 ? "Zeen answers any time. Handoffs outside office hours wait for your team." : "Outside office hours Zeen stays quiet and only your message below is sent."} />
              <div className="mt-2 grid grid-cols-2 gap-[14px]">
                <div>
                  <div className="mb-2 text-[13.5px] text-soft">{t("Team office hours (for handoffs)")}</div>
                  <button type="button" onClick={() => setEditingHours(true)} className="flex min-h-[46px] w-full cursor-pointer items-center justify-between gap-3 rounded-[14px] border border-[rgba(255,255,255,0.12)] bg-[rgba(255,255,255,0.04)] px-[14px] py-2 text-left text-[15px] focus-visible:outline-2 focus-visible:outline-cyan">
                    <span>{hoursSummary(s.days)}</span>
                    <span className="shrink-0 text-[13px] text-cyan-text">{t("Edit")}</span>
                  </button>
                </div>
                <Field label={t("Time zone")}>{(id) => <Select id={id} value={s.timezone} onChange={(timezone) => set({ timezone })} options={p.timezones.map((z) => ({ value: z.id, label: z.label }))} />}</Field>
              </div>
              <Field className="mt-[14px]" label={s.open247 ? t("Out-of-hours handoff message") : t("Message sent outside office hours")} hint={s.open247 ? t("Added under Zeen's reply when a chat is handed over while your team is away. Leave empty to add nothing.") : t("Leave empty to send a short standard message.")}>
                {(id) => <Input id={id} maxLength={300} placeholder={t("Our team will reply from 9am.")} value={s.awayMessage} onChange={(e) => set({ awayMessage: e.target.value })} />}
              </Field>
              {editingHours && <HoursDialog days={s.days} onClose={() => setEditingHours(false)} onDone={(days) => { set({ days }); setEditingHours(false); }} />}
            </Section>
          </fieldset>

          <fieldset {...owned}>
            <Section id="handoff" intro="When Zeen passes a chat to a person.">
              <SwitchRow label={t("Customer asks for a person")} title={t("Customer asks for a person")} note="Always on" checked locked />
              <SwitchRow label={t("Complaint or problem with a booking")} title={t("Complaint or problem with a booking")} note="Always on. This includes payment disputes and emergencies." checked locked />
              <SwitchRow label={t("Zeen can't answer")} title={t("Zeen can't answer from your knowledge base")} note="Always on. Zeen says the team will check, and the question goes to Unanswered." checked locked />
              <SwitchRow label={t("Trip value rule")} title={<>{t("Trip value is over")} <b className="text-mint-text">{formatMoney(s.rules.tripValue.over, p.currency)}</b></>} note="Big trips always get a human touch. Based on the customer's budget or the price Zeen quotes for their group." checked={s.rules.tripValue.on} onChange={(on) => set({ rules: { ...s.rules, tripValue: { ...s.rules.tripValue, on } } })}>
                <div className="flex items-center gap-1 text-[13px] text-mist">
                  {symbol}
                  <Input aria-label={t("Trip value limit")} inputMode="numeric" className="h-9! w-[100px]! text-[14px]!" value={s.rules.tripValue.over || ""} onChange={(e) => set({ rules: { ...s.rules, tripValue: { ...s.rules.tripValue, over: number(e.target.value) } } })} />
                </div>
              </SwitchRow>
              <SwitchRow label={t("Group size rule")} title={t("Group of {n} or more travellers", { n: s.rules.groupSize.min })} checked={s.rules.groupSize.on} onChange={(on) => set({ rules: { ...s.rules, groupSize: { ...s.rules.groupSize, on } } })}>
                <Input aria-label={t("Group size limit")} inputMode="numeric" className="h-9! w-[100px]! text-[14px]!" value={s.rules.groupSize.min || ""} onChange={(e) => set({ rules: { ...s.rules, groupSize: { ...s.rules.groupSize, min: number(e.target.value) } } })} />
              </SwitchRow>
              <SwitchRow label={t("Few seats left rule")} title={t("A trip Zeen offers is nearly full")} note={t("Zeen still answers, then the team is told so they can close it while seats last. Uses the seats you enter on each departure.")} checked={s.rules.fewSeats.on} onChange={(on) => set({ rules: { ...s.rules, fewSeats: { on } } })} />
              <div className="mt-3">
                <div className="mb-2 text-[13.5px] text-soft">{t("Send handoffs to")}</div>
                <div className="flex flex-wrap gap-2">
                  {p.team.map((m) => {
                    const on = s.recipients.includes(m.userId);
                    return (
                      <button key={m.userId} type="button" aria-pressed={on} onClick={() => set({ recipients: on ? s.recipients.filter((x) => x !== m.userId) : [...s.recipients, m.userId] })} className={cx("inline-flex h-10 cursor-pointer items-center gap-2 rounded-full border pl-[6px] pr-[14px] text-[14px] focus-visible:outline-2 focus-visible:outline-cyan", on ? "border-[rgba(61,220,151,0.55)] bg-[rgba(61,220,151,0.10)]" : "border-[rgba(255,255,255,0.12)] bg-[rgba(255,255,255,0.02)] text-mist")}>
                        <Avatar size={28} className="text-[11px]" style={{ background: m.color }}>{m.initial}</Avatar>
                        {m.name.split(" ")[0]}
                        {on && <ZIcon name="check" size={13} className="text-mint-text" />}
                      </button>
                    );
                  })}
                  <button type="button" aria-pressed={s.roundRobin} onClick={() => set({ roundRobin: !s.roundRobin })} className={cx("inline-flex h-10 cursor-pointer items-center gap-2 rounded-full border px-[14px] text-[13.5px] focus-visible:outline-2 focus-visible:outline-cyan", s.roundRobin ? "border-[rgba(61,220,151,0.55)] bg-[rgba(61,220,151,0.10)]" : "border-dashed border-[rgba(255,255,255,0.16)] text-mist")}>
                    {t("Round robin")}
                    {s.roundRobin && <ZIcon name="check" size={13} className="text-mint-text" />}
                  </button>
                </div>
                <Hint>{s.recipients.length === 0 ? t("Nobody is picked, so everyone on the team is included. ") : ""}{s.roundRobin ? t("Each handoff goes to one of them in turn.") : t("Everyone included is told, and anyone can take the chat.")}</Hint>
              </div>
            </Section>
          </fieldset>

          <TeamSection agencyId={p.agencyId} team={p.team} meId={p.meId} isOwner={p.isOwner} seats={p.seats} />
          <OccasionsSection agencyId={p.agencyId} occasions={p.occasions} />

          <Section id="whatsapp" intro="The number customers message."><div>{p.whatsapp}</div></Section>

          <fieldset {...owned}>
            <Section id="limit" title={t("Monthly reply limit")} intro="A safety cap on what Zeen sends.">
              <div className="flex items-baseline gap-2">
                <span className="text-[26px] font-semibold">{p.usage.used.toLocaleString("en-GB")}</span>
                <span className="text-dim">{t("of")} {p.usage.cap.toLocaleString("en-GB")} {t("replies this month")}</span>
                {percent >= 80 && <Pill color="#FFD27A" className="ml-auto">{percent >= 100 ? t("Limit reached") : t("Over 80%")}</Pill>}
              </div>
              <div role="progressbar" aria-label={t("Replies used this month")} aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100} className="mt-3 h-2 rounded-[4px] bg-[rgba(255,255,255,0.07)]">
                <div className={cx("h-2 rounded-[4px]", percent >= 80 ? "bg-amber" : "bg-mint")} style={{ width: `${percent}%` }} />
              </div>
              <Hint>{t("Zeen pauses at 100%. New messages are still saved, and we email you.")}</Hint>
              {p.isOwner && p.billing?.packPrice && (
                <div className="mt-3 flex items-center gap-3">
                  <GlassButton disabled={leaving} onClick={() => checkout(buyRepliesAction)}>{t("Buy 500 more replies ·")} {p.billing.packPrice}</GlassButton>
                  <span className="text-[12.5px] text-dim">{t("One payment. They don’t expire, and are used after your plan’s replies.")}</span>
                </div>
              )}
              <Field className="mt-[14px] max-w-[320px]" label={t("Your own lower limit (optional)")} hint={t("Meta bills each reply to your WhatsApp account. Leave empty to use your plan's {n}.", { n: p.usage.planCap.toLocaleString("en-GB") })}>
                {(id) => <Input id={id} inputMode="numeric" placeholder={p.usage.planCap.toLocaleString("en-GB")} value={s.replyLimit} onChange={(e) => set({ replyLimit: e.target.value })} />}
              </Field>
            </Section>
          </fieldset>

          <fieldset {...owned}>
            <Section id="privacy" intro="Retention and paperwork.">
              <div className="grid grid-cols-2 gap-[14px]">
                <Field label={t("Delete inactive customers after")}>
                  {(id) => <Select id={id} value={String(s.retentionMonths)} onChange={(v) => set({ retentionMonths: Number(v) })} options={[...new Set([...RETENTION_CHOICES, saved.retentionMonths])].sort((a, b) => a - b).map((m) => ({ value: String(m), label: `${m} months` }))} />}
                </Field>
                <div>
                  <div className="mb-2 text-[13.5px] text-soft">{t("Data Processing Agreement")}</div>
                  <Link href="/whatsapp-umrah/dpa" target="_blank" className="flex h-[46px] items-center justify-center gap-2 rounded-full border border-[rgba(255,255,255,0.12)] bg-[rgba(255,255,255,0.035)] text-[14px] text-soft no-underline focus-visible:outline-2 focus-visible:outline-cyan"><ZIcon name="doc" size={15} />{t("View DPA")}</Link>
                </div>
              </div>
            </Section>
          </fieldset>

          <Section id="billing" intro="Your plan with Zenith Studio.">
            {p.billing ? (
              <div className="flex items-center gap-4">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-[10px]">
                    <span className="text-[16px] font-semibold">{p.billing.planName}</span>
                    <Pill color={p.billing.active ? "#3DDC97" : "#FFD27A"} dot>{p.billing.statusLabel}</Pill>
                  </div>
                  <div className="mt-1 text-[13px] text-dim">{p.billing.replies.toLocaleString("en-GB")} {t("AI replies a month ·")} {p.seats} {p.seats === 1 ? t("seat") : t("seats")} · {p.billing.catalogue} {t("live trips and packages ·")} {p.billing.price} {p.billing.yearly ? t("a year, billed through Whop") : t("a month, billed through Whop")}</div>
                  {p.billing.yearly && p.billing.active && p.billing.planName !== `Zeen ${PRO.name}` && <div className="mt-1 text-[13px] text-dim">{t("To move to Agency Pro on yearly billing, email hello@zenith-studio.site.")}</div>}
                  {p.billing.trialNote && <div className="mt-1 text-[13px] text-amber">{p.billing.trialNote}</div>}
                  {p.billing.upgrade && <div className="mt-3 flex items-center gap-2 text-[13px] text-[#C7B0FF]"><ZIcon name="sparkle" size={14} className="shrink-0" />{PRO_ADDS}</div>}
                  {p.isOwner && p.billing.upgrade && (
                    <div className="mt-3 flex items-center gap-3">
                      <PrimaryButton disabled={leaving} onClick={() => checkout(upgradePlanAction)}>{t("Upgrade to Agency Pro ·")} {p.billing.upgrade}</PrimaryButton>
                      <span className="text-[12.5px] text-dim">{t("Charged now, with no new free trial. Your current subscription is cancelled.")}</span>
                    </div>
                  )}
                </div>
                {p.isOwner && p.billing.canCancel && <ConfirmRemove label={t("Cancel plan")} title={t("Cancel your plan?")} description={t("Zeen keeps working until the end of the period you have paid for, then stops.")} onConfirm={async () => { const r = await cancelPlanAction(p.agencyId); if (!r.ok) setError(r.error); else router.refresh(); }} />}
              </div>
            ) : (
              <div className="text-[13.5px] text-mist">{t("There is no subscription on this account.")}</div>
            )}
          </Section>

          {p.isOwner && (
            <div className="sticky bottom-4 z-20 flex items-center gap-3 rounded-full border border-[rgba(255,255,255,0.12)] bg-popover py-3 pl-[22px] pr-3 shadow-[0_24px_60px_rgba(0,0,0,0.65)]">
              <span className="size-2 shrink-0 rounded-[4px]" style={{ background: error ? "#FF9BB0" : dirty ? "#FFD27A" : "#3DDC97" }} />
              <span role={error ? "alert" : "status"} className={cx("min-w-0 flex-1 text-[14px]", error && "text-ember-text")}>{t(error) || (dirty ? t("You have unsaved changes") : done ? t("Settings saved") : t("No unsaved changes"))}</span>
              <GlassButton disabled={!dirty || pending} onClick={() => { setS(saved); setError(""); }}>{t("Discard")}</GlassButton>
              <PrimaryButton disabled={!dirty || pending} onClick={save}>{pending ? t("Saving...") : t("Save settings")}</PrimaryButton>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function HoursDialog({ days, onClose, onDone }: { days: Days; onClose: () => void; onDone: (days: Days) => void }) {
  const t = useT();
  const [draft, setDraft] = useState(days);
  const upd = (k: keyof Days, patch: Partial<Days[keyof Days]>) => setDraft((d) => ({ ...d, [k]: { ...d[k], ...patch } }));
  const time = "h-10! w-[120px]! text-[14px]!";
  return (
    <Modal open onOpenChange={(o) => !o && onClose()} title={t("Team office hours")} description={t("When your team can answer. Choose Done, then save the page.")} width={460}>
      <div className="flex flex-col gap-2">
        {DAYS.map(([k, label]) => (
          <div key={k} className="flex h-10 items-center gap-3">
            <Toggle aria-label={`${label} open`} checked={draft[k].on} onChange={(on) => upd(k, { on })} />
            <span className="w-10 text-[14px]">{label}</span>
            {draft[k].on ? (
              <>
                <Input type="time" aria-label={`${label} opens`} style={{ colorScheme: "dark" }} className={time} value={draft[k].open} onChange={(e) => upd(k, { open: e.target.value })} />
                <span className="text-dim">to</span>
                <Input type="time" aria-label={`${label} closes`} style={{ colorScheme: "dark" }} className={time} value={draft[k].close} onChange={(e) => upd(k, { close: e.target.value })} />
              </>
            ) : (
              <span className="text-[13.5px] text-dim">{t("Closed")}</span>
            )}
          </div>
        ))}
        <div className="mt-3 flex justify-end gap-2">
          <GhostButton onClick={onClose}>{t("Cancel")}</GhostButton>
          <PrimaryButton onClick={() => onDone(draft)}>{t("Done")}</PrimaryButton>
        </div>
      </div>
    </Modal>
  );
}
