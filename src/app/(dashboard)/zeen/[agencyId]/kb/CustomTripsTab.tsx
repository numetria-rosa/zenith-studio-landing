"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Card, CellInput, Field, Input, MoneyInput, ParsedInput, PickChip, PrimaryButton, RowItem, RowTable, Segmented, Select, ToggleRow, ZIcon } from "@/components/zeen";
import { useT } from "@/components/wa/i18n";
import { LEVELS, LEVEL_LABEL, MAX_OWN, MAX_ROWS, OPTIONAL_QUESTIONS, REPLY_LABEL, REPLY_WITHIN, type CustomTrips, type GuideRow, type OptionalQuestion } from "@/lib/zeen/kb/custom";
import { formatMoney, parseCount, parseMoney, symbolFor, type Currency } from "@/lib/zeen/kb/money";
import { saveCustomTripsAction } from "./actions";

const QUESTION_LABEL: Record<OptionalQuestion, string> = { budget: "Budget", departure: "Leaving from, and flights", mustSee: "Must see", style: "Hotel style", pace: "Pace", occasion: "Occasion", past: "Past trips", decide: "Decides by" };
const COLS = "grid-cols-[minmax(0,1.3fr)_130px_minmax(0,1.1fr)_100px_100px_36px]";
const list = (text: string) => text.split(",").map((s) => s.trim()).filter(Boolean);
const listText = (v: string[]) => v.join(", ");
const count = (v: number | null) => (v === null ? "" : String(v));

/** Knowledge base › Custom trips: how the agency plans a trip from scratch. One page, saved with one button. */
export function CustomTripsTab({ agencyId, initial, currency }: { agencyId: string; initial: CustomTrips; currency: Currency }) {
  const t = useT();
  const router = useRouter();
  const [f, setF] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const upd = (patch: Partial<CustomTrips>) => { setNote(null); setF((x) => ({ ...x, ...patch })); };
  const row = (i: number, patch: Partial<GuideRow>) => upd({ rows: f.rows.map((r, n) => (n === i ? { ...r, ...patch } : r)) });
  const money = (v: number | null) => (v === null ? "" : formatMoney(v, currency));
  const symbol = symbolFor(currency);

  async function save() {
    setBusy(true);
    try {
      const r = await saveCustomTripsAction(agencyId, f);
      setNote(r.ok ? { ok: true, text: "Saved" } : { ok: false, text: r.error });
      if (r.ok) router.refresh();
    } catch {
      setNote({ ok: false, text: "Something went wrong. Please try again." });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex max-w-[900px] flex-col gap-4">
      <Card as="section" className="p-6">
        <ToggleRow side="right" title={<span className="text-[19px] font-semibold">{t("Plan trips from scratch")}</span>} description={t("When no ready made trip fits, Zeen asks the questions you would ask and passes you the full brief. You design the trip.")} checked={f.on} onChange={(on) => upd({ on })} />
        <Field className="mt-4" label={t("Places you plan trips to")} hint={t("Countries or regions, separated by commas. For example: Italy, Greece, Costa Rica.")}>
          {(id) => <ParsedInput value={f.places} format={listText} parse={list} onValue={(places) => upd({ places })}>{(p) => <Input id={id} {...p} />}</ParsedInput>}
        </Field>
        <Field className="mt-4" label={t("Places you don't plan")} hint={t("Zeen says so kindly and names the places you do plan.")}>
          {(id) => <ParsedInput value={f.notPlaces} format={listText} parse={list} onValue={(notPlaces) => upd({ notPlaces })}>{(p) => <Input id={id} {...p} />}</ParsedInput>}
        </Field>
      </Card>

      <Card as="section" className="p-6">
        <h2 className="m-0 text-[19px] font-semibold">{t("Your limits")}</h2>
        <div className="mt-1 text-[13.5px] text-mist">{t("Leave any of them empty. A request outside a limit still reaches you, with a note.")}</div>
        <div className="mt-4 grid grid-cols-4 gap-[14px]">
          <Field label={t("Shortest trip (nights)")}>{(id) => <ParsedInput value={f.minNights} format={count} parse={parseCount} onValue={(minNights) => upd({ minNights })}>{(p) => <Input id={id} inputMode="numeric" {...p} />}</ParsedInput>}</Field>
          <Field label={t("Least notice (days)")}>{(id) => <ParsedInput value={f.minNoticeDays} format={count} parse={parseCount} onValue={(minNoticeDays) => upd({ minNoticeDays })}>{(p) => <Input id={id} inputMode="numeric" {...p} />}</ParsedInput>}</Field>
          <Field label={t("Largest group")}>{(id) => <ParsedInput value={f.maxGroup} format={count} parse={parseCount} onValue={(maxGroup) => upd({ maxGroup })}>{(p) => <Input id={id} inputMode="numeric" {...p} />}</ParsedInput>}</Field>
          <Field label={t("Smallest total budget")}>{(id) => <ParsedInput value={f.minBudget} format={count} parse={parseMoney} onValue={(minBudget) => upd({ minBudget })}>{(p) => <MoneyInput id={id} symbol={symbol} {...p} />}</ParsedInput>}</Field>
        </div>
      </Card>

      <Card as="section" className="p-6">
        <h2 className="m-0 text-[19px] font-semibold">{t("The price")}</h2>
        <div className="mb-3 mt-1 text-[13.5px] text-mist">{t("Zeen never makes up a price. You choose what it may say.")}</div>
        <Segmented aria-label={t("The price")} value={f.priceMode} onChange={(priceMode) => upd({ priceMode })} options={[{ value: "pass", label: "I price every trip myself" }, { value: "guide", label: "Give my guide price" }]} />
        {f.priceMode === "guide" && (
          <div className="mt-4">
            <div className="mb-3 text-[13.5px] text-mist">{t("Your usual price per person, per night. Zeen gives the range for the whole group and says you confirm the exact price. A place that is not here gets no price.")}</div>
            <RowTable cols={COLS} heads={["Place", "Level", "Dates", "Lowest", "Highest", ""]} addLabel="Add a price" onAdd={() => f.rows.length < MAX_ROWS && upd({ rows: [...f.rows, { place: f.places[0] ?? "", level: "comfort", dates: "", low: null, high: null }] })}>
              {f.rows.map((r, i) => (
                <RowItem key={i} cols={COLS} removeLabel={t("Remove")} onRemove={() => upd({ rows: f.rows.filter((_, n) => n !== i) })}>
                  <CellInput aria-label={t("Place")} value={r.place} onChange={(e) => row(i, { place: e.target.value })} />
                  <Select aria-label={t("Level")} className="h-10! text-[14px]!" value={r.level} onChange={(level) => row(i, { level })} options={LEVELS.map((l) => ({ value: l, label: LEVEL_LABEL[l] }))} />
                  <CellInput aria-label={t("Dates")} placeholder={t("All year")} value={r.dates} onChange={(e) => row(i, { dates: e.target.value })} />
                  <ParsedInput value={r.low} format={money} parse={parseMoney} onValue={(low) => row(i, { low })}>{(p) => <CellInput tone="mint" inputMode="decimal" aria-label={t("Lowest")} {...p} />}</ParsedInput>
                  <ParsedInput value={r.high} format={money} parse={parseMoney} onValue={(high) => row(i, { high })}>{(p) => <CellInput tone="mint" inputMode="decimal" aria-label={t("Highest")} {...p} />}</ParsedInput>
                </RowItem>
              ))}
            </RowTable>
            <div className="mt-3 grid grid-cols-2 items-end gap-[14px]">
              <Field label={t("Children pay (% of the adult price)")} hint={t("Leave empty to price trips with children yourself.")}>
                {(id) => <ParsedInput value={f.childPercent} format={count} parse={parseCount} onValue={(childPercent) => upd({ childPercent })}>{(p) => <Input id={id} inputMode="numeric" {...p} />}</ParsedInput>}
              </Field>
              <ToggleRow box="content" title={t("These prices include flights")} checked={f.flightsIncluded} onChange={(flightsIncluded) => upd({ flightsIncluded })} />
            </div>
          </div>
        )}
        <div className="mt-5 grid grid-cols-[1fr_1fr_2fr] gap-[14px]">
          <Field label={t("Planning fee")}>{(id) => <ParsedInput value={f.fee.amount} format={count} parse={parseMoney} onValue={(amount) => upd({ fee: { ...f.fee, amount } })}>{(p) => <MoneyInput id={id} symbol={symbol} {...p} />}</ParsedInput>}</Field>
          <Field label={t("Charged")}>{(id) => <Select id={id} value={f.fee.per} onChange={(per) => upd({ fee: { ...f.fee, per } })} options={[{ value: "trip", label: "Per trip" }, { value: "person", label: "Per person" }]} />}</Field>
          <Field label={t("When it is paid, and if it comes off the price")}>{(id) => <Input id={id} maxLength={200} placeholder={t("Paid before I start, and taken off the final price.")} value={f.fee.note} onChange={(e) => upd({ fee: { ...f.fee, note: e.target.value } })} />}</Field>
        </div>
        {f.fee.amount !== null && <ToggleRow box="content" title={t("Mention the fee before the chat is passed to you")} checked={f.fee.tell} onChange={(tell) => upd({ fee: { ...f.fee, tell } })} />}
      </Card>

      <Card as="section" className="p-6">
        <h2 className="m-0 text-[19px] font-semibold">{t("What Zeen asks")}</h2>
        <div className="mb-3 mt-1 text-[13.5px] text-mist">{t("Place, dates, nights and travellers are always asked, two at a time, and never when the client has already said it. Choose the rest.")}</div>
        <div className="flex flex-wrap gap-2">
          {OPTIONAL_QUESTIONS.map((q) => <PickChip key={q} label={QUESTION_LABEL[q]} on={f.questions[q]} onClick={() => upd({ questions: { ...f.questions, [q]: !f.questions[q] } })} />)}
        </div>
        <div className="mt-4 text-[13.5px] text-soft">{t("Your own questions (up to 3)")}</div>
        {Array.from({ length: MAX_OWN }, (_, i) => (
          <Input key={i} className="mt-2" maxLength={160} aria-label={t("Your own question {n}", { n: i + 1 })} placeholder={i === 0 ? t("Does anyone in your group have trouble walking?") : ""} value={f.own[i] ?? ""} onChange={(e) => upd({ own: Array.from({ length: MAX_OWN }, (_, n) => (n === i ? e.target.value : (f.own[n] ?? ""))) })} />
        ))}
        <div className="mt-2 text-[12.5px] text-dim">{t("Zeen asks them word for word, to clients who write in the same language. For the others they are listed in the brief.")}</div>
        <Field className="mt-4 max-w-[300px]" label={t("You reply to the client")}>{(id) => <Select id={id} value={f.replyWithin} onChange={(replyWithin) => upd({ replyWithin })} options={REPLY_WITHIN.map((r) => ({ value: r, label: REPLY_LABEL[r] }))} />}</Field>
      </Card>

      <div className="flex items-center gap-4">
        <PrimaryButton disabled={busy} onClick={save}><ZIcon name="check" size={16} strokeWidth={2.4} />{busy ? t("Saving...") : t("Save")}</PrimaryButton>
        {note && <div role={note.ok ? "status" : "alert"} className={note.ok ? "text-[14px] text-mint-text" : "text-[14px] text-ember-text"}>{t(note.text)}</div>}
      </div>
    </div>
  );
}
