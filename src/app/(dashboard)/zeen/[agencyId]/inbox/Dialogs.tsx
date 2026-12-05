"use client";

import { useMemo, useState } from "react";
import { Field, GhostButton, Input, MoneyInput, PrimaryButton, Select, Stepper, Textarea, ZIcon } from "@/components/zeen";
import { Modal } from "@/components/wa/ConfirmDialog";
import { formatMoney, parseCount, parseMoney, symbolFor, type Currency } from "@/lib/zeen/kb/money";
import type { PackageFields } from "@/lib/zeen/kb/package";
import type { TripFields } from "@/lib/zeen/kb/trip";
import { cleanPaymentUrl, includedFromPackage, includedFromTrip, paymentLinkMessage, pricePackage, priceTrip, quoteMessage, seasonFor, type Party } from "@/lib/zeen/quote";
import { sendPaymentLinkAction, sendQuoteAction } from "./actions";
import { useT } from "@/components/wa/i18n";

export type QuoteOption = { id: string; title: string } & ({ kind: "trip"; fields: TripFields } | { kind: "package"; fields: PackageFields; nights: number | null; destination: string | null });

type Common = { agencyId: string; conversationId: string; firstName: string; agencyName: string; currency: Currency; open: boolean; onOpenChange: (o: boolean) => void; windowOpen: boolean; onSent: () => void };

const CLOSED_NOTE = "The 24-hour free reply window has closed, so this can't be sent as a normal message. Send an approved template first; when the customer replies, the window opens again.";

/** "Build a quote": pick a trip or package and the group, check the price from the knowledge base, edit the message, send. */
export function QuoteDialog({ options, startWith, party, travelDates, ...c }: Common & { options: QuoteOption[]; startWith: string | null; party: Party; travelDates: string | null }) {
  const t = useT();
  const first = options.find((o) => startWith && o.title.toLowerCase() === startWith.toLowerCase()) ?? options[0];
  const [pick, setPick] = useState(first?.id ?? "");
  // "" means no season is certain, so the teammate has to choose one.
  const seasonOf = (o: QuoteOption | undefined) => (o?.kind === "trip" ? String(seasonFor(o.fields.seasons, travelDates) ?? "") : "");
  const [season, setSeason] = useState(() => seasonOf(first));
  const [group, setGroup] = useState<Party>(first?.kind === "package" ? { adults: first.fields.adults, children: first.fields.children, infants: first.fields.infants } : party);
  const [totalText, setTotal] = useState<string | null>(null);
  const [depositText, setDeposit] = useState<string | null>(null);
  const [days, setDays] = useState("7");
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const item = options.find((o) => o.id === pick);
  const needSeason = item?.kind === "trip" && season === "";
  const priced = !item ? null : item.kind === "trip" ? priceTrip(item.fields, needSeason ? -1 : Number(season), group) : pricePackage(item.fields, group);
  const total = totalText === null ? (priced?.total ?? null) : parseMoney(totalText);
  const deposit = depositText === null ? (priced?.deposit ?? null) : parseMoney(depositText);
  const validDays = parseCount(days) || 7;
  const built = useMemo(
    () => (item && total !== null ? quoteMessage({ firstName: c.firstName, title: item.title, nights: item.kind === "trip" ? item.fields.nights : item.nights, party: group, total, deposit, included: item.kind === "trip" ? includedFromTrip(item.fields) : includedFromPackage(item.fields), validDays, currency: c.currency, agencyName: c.agencyName }) : ""),
    [item, total, deposit, group, validDays, c.firstName, c.currency, c.agencyName],
  );
  const text = message ?? built;
  // Changing what is quoted rebuilds the message and the prices.
  const reset = () => { setTotal(null); setDeposit(null); setMessage(null); };

  async function send() {
    if (!item || needSeason || total === null) return setError(needSeason ? "Choose the season first." : "Set the total first.");
    setBusy(true);
    setError("");
    const r = await sendQuoteAction(c.agencyId, c.conversationId, { text, total, validDays, title: item.title, destination: item.kind === "trip" ? item.fields.destination.split(",")[0]!.trim() : item.destination });
    setBusy(false);
    if (!r.ok) return setError(r.error);
    c.onOpenChange(false);
    c.onSent();
  }

  return (
    <Modal open={c.open} onOpenChange={c.onOpenChange} title={t("Build a quote")} description={t("Prices come from your trips and packages. Check them, then send.")} width={640}>
      {options.length === 0 ? (
        <p className="m-0 text-[14px] text-mist">{t("Add a live trip or package in the Knowledge base first. Quotes are built from them.")}</p>
      ) : (
        <div className="flex flex-col gap-[14px]">
          <div className="grid grid-cols-2 gap-[14px]">
            <Field label={t("Trip or package")}>{(id) => <Select id={id} value={pick} onChange={(v) => { setPick(v); const o = options.find((x) => x.id === v); setSeason(seasonOf(o)); setGroup(o?.kind === "package" ? { adults: o.fields.adults, children: o.fields.children, infants: o.fields.infants } : party); reset(); }} options={options.map((o) => ({ value: o.id, label: `${o.title} · ${o.kind === "trip" ? "Trip" : "Package"}` }))} />}</Field>
            {item?.kind === "trip" && <Field label={t("Season")}>{(id) => <Select id={id} placeholder={t("Choose a season")} value={season || null} onChange={(v) => { setSeason(v); reset(); }} options={item.fields.seasons.map((s, i) => ({ value: String(i), label: `${s.name || `Season ${i + 1}`}${s.dates ? ` · ${s.dates}` : ""}${s.adult !== null ? ` · ${formatMoney(s.adult, c.currency)}` : ""}` }))} />}</Field>}
          </div>
          <div className="flex gap-6">
            {([["adults", "Adults", 1], ["children", "Children", 0], ["infants", "Infants", 0]] as const).map(([k, label, min]) => (
              <div key={k}>
                <div className="mb-2 text-[13.5px] text-soft">{label}</div>
                <Stepper label={label.toLowerCase()} value={group[k]} min={min} max={30} onChange={(v) => { setGroup({ ...group, [k]: v }); reset(); }} />
              </div>
            ))}
          </div>
          {needSeason ? <div className="rounded-xl border border-[rgba(255,210,122,0.35)] bg-[rgba(255,210,122,0.07)] px-3 py-2 text-[13px] text-soft">{travelDates ? `No single season matches "${travelDates}". Choose the right one before sending.` : t("We don't know their travel dates yet. Choose the season before sending.")}</div> : priced?.note && <div className="rounded-xl border border-[rgba(255,210,122,0.35)] bg-[rgba(255,210,122,0.07)] px-3 py-2 text-[13px] text-soft">{priced.note}</div>}
          <div className="grid grid-cols-3 gap-[14px]">
            <Field label={t("Total")}>{(id) => <MoneyInput id={id} symbol={symbolFor(c.currency)} value={totalText ?? (priced?.total ?? "").toString()} onChange={(e) => { setTotal(e.target.value); setMessage(null); }} />}</Field>
            <Field label={t("Deposit")}>{(id) => <MoneyInput id={id} symbol={symbolFor(c.currency)} value={depositText ?? (priced?.deposit ?? "").toString()} onChange={(e) => { setDeposit(e.target.value); setMessage(null); }} />}</Field>
            <Field label={t("Price held for (days)")}>{(id) => <Input id={id} inputMode="numeric" value={days} onChange={(e) => { setDays(e.target.value); setMessage(null); }} />}</Field>
          </div>
          <Field label={t("Message")}>{(id) => <Textarea id={id} rows={9} value={text} onChange={(e) => setMessage(e.target.value)} className="text-[14px]!" />}</Field>
          {!c.windowOpen && <div className="text-[13px] text-amber">{CLOSED_NOTE}</div>}
          {error && <div role="alert" className="text-[13px] text-ember-text">{t(error)}</div>}
          <div className="flex justify-end gap-2">
            <GhostButton onClick={() => c.onOpenChange(false)}>{t("Cancel")}</GhostButton>
            <PrimaryButton disabled={busy || !c.windowOpen || needSeason || total === null || !text.trim()} onClick={send}>
              <ZIcon name="send" size={15} strokeWidth={2} />
              {busy ? t("Sending...") : t("Send quote")}
            </PrimaryButton>
          </div>
        </div>
      )}
    </Modal>
  );
}

/** "Send payment link": the agency's own payment page, with a message. Zenith never takes the money. */
export function PaymentDialog({ defaultUrl, suggestedAmount, canSaveDefault, ...c }: Common & { defaultUrl: string; suggestedAmount: number | null; canSaveDefault: boolean }) {
  const t = useT();
  const [url, setUrl] = useState(defaultUrl);
  const [amountText, setAmount] = useState(suggestedAmount === null ? "" : String(suggestedAmount));
  const [what, setWhat] = useState("deposit");
  const [save, setSave] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const good = cleanPaymentUrl(url);
  const amount = parseMoney(amountText);
  const built = good ? paymentLinkMessage({ firstName: c.firstName, amount, what, url: good, currency: c.currency, agencyName: c.agencyName }) : "";
  const text = message ?? built;

  async function send() {
    setBusy(true);
    setError("");
    const r = await sendPaymentLinkAction(c.agencyId, c.conversationId, { url, text, amount, saveAsDefault: save });
    setBusy(false);
    if (!r.ok) return setError(r.error);
    c.onOpenChange(false);
    c.onSent();
  }

  return (
    <Modal open={c.open} onOpenChange={c.onOpenChange} title={t("Send payment link")} description={t("Paste the link from your own payment provider. The money goes straight to you; we never handle it.")} width={560}>
      <div className="flex flex-col gap-[14px]">
        <Field label={t("Your payment link")} hint={url && !good ? t("It must be a full https:// address.") : undefined}>{(id) => <Input id={id} inputMode="url" placeholder={t("https://")} value={url} onChange={(e) => { setUrl(e.target.value); setMessage(null); }} />}</Field>
        <div className="grid grid-cols-2 gap-[14px]">
          <Field label={t("Amount (shown in the message)")}>{(id) => <MoneyInput id={id} symbol={symbolFor(c.currency)} value={amountText} onChange={(e) => { setAmount(e.target.value); setMessage(null); }} />}</Field>
          <Field label={t("What it's for")}>{(id) => <Input id={id} value={what} onChange={(e) => { setWhat(e.target.value); setMessage(null); }} />}</Field>
        </div>
        <Field label={t("Message")}>{(id) => <Textarea id={id} rows={6} value={text} onChange={(e) => setMessage(e.target.value)} className="text-[14px]!" />}</Field>
        {canSaveDefault && (
          <label className="flex cursor-pointer items-center gap-2 text-[13.5px] text-soft">
            <input type="checkbox" className="size-4 accent-mint" checked={save} onChange={(e) => setSave(e.target.checked)} />
            {t("Offer this link by default next time")}
          </label>
        )}
        {!c.windowOpen && <div className="text-[13px] text-amber">{CLOSED_NOTE}</div>}
        {error && <div role="alert" className="text-[13px] text-ember-text">{t(error)}</div>}
        <div className="flex justify-end gap-2">
          <GhostButton onClick={() => c.onOpenChange(false)}>{t("Cancel")}</GhostButton>
          <PrimaryButton disabled={busy || !c.windowOpen || !good || !text.trim()} onClick={send}>
            <ZIcon name="send" size={15} strokeWidth={2} />
            {busy ? t("Sending...") : t("Send link")}
          </PrimaryButton>
        </div>
      </div>
    </Modal>
  );
}
