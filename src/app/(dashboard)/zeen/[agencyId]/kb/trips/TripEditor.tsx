"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { AddChip, Card, CellInput, Chip, Field, GlassButton, Hint, Input, MoneyInput, MonoLabel, PageHeader, ParsedInput, PickChip, Pill, PrimaryButton, RowItem, RowTable, Segmented, Select, StepForm, StepSection, Textarea, ToggleRow, UploadZone, ZIcon, cx, useStepForm, type StepDef } from "@/components/zeen";
import { TripCover } from "@/components/zeen/kb/TripCover";
import { nextChipState } from "@/components/zeen/logic";
import { formatMoney, parseCount, parseMoney, symbolFor, type Currency } from "@/lib/zeen/kb/money";
import { ACCOMMODATION, AIRPORTS, BALANCE_DUE, BOARDS, BOOK_AT_LEAST, DURATION_STYLES, EXTRA_PER, FROM_PRICE_AS, PRICE_BASES, TRIP_TYPES, durationLabel, fromPrice, nextDeparture, nightsLabel, seatStatus, shortDay, tripAvailability, tripCoverage, tripPreview, tripStepsComplete, tripSummaryLine, type DurationStyle, type TripFields } from "@/lib/zeen/kb/trip";
import { useDocEditor } from "@/components/zeen/useDocEditor";
import { saveTripAction } from "../actions";
import { ConfirmRemove } from "@/components/zeen/kb/parts";
import { deleteTripAction } from "../actions";
import { useT } from "@/components/wa/i18n";

type Props = { agencyId: string; currency: Currency; initial: { id: string | null; status: "DRAFT" | "LIVE" | null; fields: TripFields }; faqs: { id: string; title: string }[]; infos: { id: string; title: string }[] };

const opts = <T extends string>(list: readonly T[], current?: string) => {
  const all: string[] = current && !(list as readonly string[]).includes(current) ? [current, ...list] : [...list];
  return all.map((v) => ({ value: v as T, label: v }));
};
const STEP_TITLES = ["Basics", "Stay", "Prices", "Flights & dates", "Included", "Rules"];
const HOTEL_COLS = "grid-cols-[minmax(0,1.5fr)_110px_150px_90px_34px]";
const ROOM_COLS = "grid-cols-[minmax(0,1.4fr)_150px_120px_34px]";
const SEASON_COLS = "grid-cols-[minmax(0,0.9fr)_minmax(0,1.5fr)_104px_96px_104px_34px]";
const DEPARTURE_COLS = "grid-cols-[minmax(0,1.2fr)_150px_120px_150px_34px]";
const EXTRA_COLS = "grid-cols-[minmax(0,1.5fr)_140px_160px_34px]";

const swap = <T,>(list: T[], i: number, patch: Partial<T>) => list.map((x, j) => (j === i ? { ...x, ...patch } : x));
const without = <T,>(list: T[], i: number) => list.filter((_, j) => j !== i);
const toggle = (list: string[], v: string) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);

export function TripEditor({ agencyId, currency, initial, faqs, infos }: Props) {
  const tl = useT();
  const router = useRouter();
  const [t, setT] = useState<TripFields>(initial.fields);
  const form = useStepForm(STEP_TITLES.map((title) => ({ id: title, title, complete: false })), 0);
  const upd = (patch: Partial<TripFields>) => setT((x) => ({ ...x, ...patch }));
  const sym = symbolFor(currency);
  const money = (n: number | null) => (n === null ? "" : formatMoney(n, currency));
  const steps: StepDef[] = STEP_TITLES.map((title, i) => ({ id: title, title, complete: tripStepsComplete(t)[i] ?? false }));
  const { id, busy, note, live, saveNow } = useDocEditor({
    value: t,
    initialId: initial.id,
    initialStatus: initial.status,
    canSave: t.name.trim().length > 0,
    save: (docId, value, publish) => saveTripAction(agencyId, docId, value, publish),
    editPath: (docId) => `/zeen/${agencyId}/kb/trips/${docId}/edit`,
    doneHref: `/zeen/${agencyId}/kb?tab=trips`,
  });
  const save = (publish: boolean) => saveNow(publish);

  const coverage = tripCoverage(t);
  const doneCount = coverage.filter((c) => c.done).length;
  const from = fromPrice(t);
  const next = nextDeparture(t);
  const preview = tripPreview(t, currency);
  const included = t.included.filter((x) => x.state === "included").length;
  const excluded = t.included.filter((x) => x.state === "excluded").length;
  const [adding, setAdding] = useState(false);
  const [custom, setCustom] = useState("");
  const addCustom = () => {
    const label = custom.trim();
    if (label && !t.included.some((x) => x.label.toLowerCase() === label.toLowerCase())) upd({ included: [...t.included, { label, state: "included" }] });
    setCustom("");
    setAdding(false);
  };

  const parts = (
    <>
      {/* ---------------- 1 Basics ---------------- */}
      {form.current === 0 && (
        <StepSection title={tl("Basics")} description={tl("What customers will ask for by name.")}>
          <div className="mt-4 grid grid-cols-2 gap-[14px]">
            <Field label={tl("Trip name")}>{(fid) => <Input id={fid} value={t.name} onChange={(e) => upd({ name: e.target.value })} />}</Field>
            <Field label={tl("Destination")} hint={tl("Zeen matches enquiries to this, e.g. “Bali” or “Indonesia”.")}>
              {(fid) => (
                <div className="relative">
                  <span className="absolute left-[13px] top-[14px] text-mist"><ZIcon name="globe" size={17} /></span>
                  <Input id={fid} className="pl-[38px]!" value={t.destination} onChange={(e) => upd({ destination: e.target.value })} />
                </div>
              )}
            </Field>
          </div>
          <div className="mt-4">
            <div className="mb-2 text-[13.5px] text-soft" id="trip-types">{tl("Trip type")}</div>
            <div role="group" aria-labelledby="trip-types" className="flex flex-wrap gap-2">
              {TRIP_TYPES.map((x) => <PickChip key={x} label={x} on={t.types.includes(x)} onClick={() => upd({ types: toggle(t.types, x) })} />)}
            </div>
            <Hint>{tl("Pick all that fit. Used for filters and analytics.")}</Hint>
          </div>
          <Field className="mt-4" label={tl("Short description")} hint={tl("One or two sentences Zeen can use to describe the trip.")}>{(fid) => <Textarea id={fid} value={t.description} onChange={(e) => upd({ description: e.target.value })} />}</Field>
          <div className="mt-4">
            <div className="mb-2 text-[13.5px] text-soft">{tl("Cover image")} <span className="text-dim">{tl("(optional)")}</span></div>
            <UploadZone value={t.cover} onChange={(cover) => upd({ cover })} />
          </div>
        </StepSection>
      )}

      {/* ---------------- 2 Stay ---------------- */}
      {form.current === 1 && (
        <StepSection title={tl("Stay & itinerary")} description={tl("Where they stay and what they do.")} aside={t.nights ? <Pill color="#5CC8FF" dot>{nightsLabel(t.nights)} {tl("total")}</Pill> : undefined}>
          <div className="mt-4 grid grid-cols-3 gap-[14px]">
            <Field label={tl("Nights")}>
              {(fid) => (
                <ParsedInput value={t.nights} format={(v) => (v === null ? "" : String(v))} parse={parseCount} onValue={(nights) => upd({ nights })}>
                  {(p) => <Input id={fid} inputMode="numeric" className="font-mono" {...p} />}
                </ParsedInput>
              )}
            </Field>
            <Field label={tl("Duration shown as")}>{(fid) => <Select id={fid} value={t.durationStyle} onChange={(durationStyle) => upd({ durationStyle })} options={DURATION_STYLES.map((s) => ({ value: s as DurationStyle, label: durationLabel(t.nights || 7, s) }))} />}</Field>
            <Field label={tl("Accommodation type")}>{(fid) => <Select id={fid} value={t.accommodation} onChange={(accommodation) => upd({ accommodation })} options={opts(ACCOMMODATION, t.accommodation)} />}</Field>
          </div>
          <RowTable className="mt-4" cols={HOTEL_COLS} heads={["Hotel", "Stars", "Board", "Nights", ""]} addLabel="Add another hotel" onAdd={() => upd({ hotels: [...t.hotels, { name: "", stars: null, board: "Breakfast", nights: null }] })}>
            {t.hotels.map((h, i) => (
              <RowItem key={i} cols={HOTEL_COLS} removeLabel={`Remove hotel ${i + 1}`} onRemove={() => upd({ hotels: without(t.hotels, i) })}>
                <CellInput aria-label={tl("Hotel name")} value={h.name} onChange={(e) => upd({ hotels: swap(t.hotels, i, { name: e.target.value }) })} />
                <ParsedInput value={h.stars} format={(v) => (v ? `${v} ★` : "")} parse={(s) => { const n = parseCount(s.replace(/[^\d]/g, "").slice(0, 1)); return n && n >= 1 && n <= 5 ? n : null; }} onValue={(stars) => upd({ hotels: swap(t.hotels, i, { stars }) })}>
                  {(p) => <CellInput aria-label={tl("Stars")} tone="amber" {...p} />}
                </ParsedInput>
                <Select aria-label={tl("Board")} value={h.board} onChange={(board) => upd({ hotels: swap(t.hotels, i, { board }) })} options={opts(BOARDS, h.board)} />
                <ParsedInput value={h.nights} format={(v) => (v === null ? "" : String(v))} parse={parseCount} onValue={(nights) => upd({ hotels: swap(t.hotels, i, { nights }) })}>
                  {(p) => <CellInput aria-label={tl("Nights at this hotel")} inputMode="numeric" {...p} />}
                </ParsedInput>
              </RowItem>
            ))}
          </RowTable>
          <div className="mt-4 text-[13.5px] text-soft">{tl("Room types")}</div>
          <RowTable className="mt-4" cols={ROOM_COLS} heads={["Room", "Supplement pp", "Sleeps", ""]} addLabel="Add room type" onAdd={() => upd({ rooms: [...t.rooms, { name: "", supplement: null, sleeps: null }] })}>
            {t.rooms.map((r, i) => (
              <RowItem key={i} cols={ROOM_COLS} removeLabel={`Remove room type ${i + 1}`} onRemove={() => upd({ rooms: without(t.rooms, i) })}>
                <CellInput aria-label={tl("Room")} value={r.name} onChange={(e) => upd({ rooms: swap(t.rooms, i, { name: e.target.value }) })} />
                <ParsedInput value={r.supplement} format={(v) => (v === null ? "" : v === 0 ? "Included" : `+ ${money(v)}`)} parse={(s) => (/^\s*incl/i.test(s) ? 0 : parseMoney(s.replace(/^\s*\+/, "")))} onValue={(supplement) => upd({ rooms: swap(t.rooms, i, { supplement }) })}>
                  {(p) => <CellInput aria-label={tl("Supplement per person")} tone={r.supplement === 0 ? "mint" : "amber"} {...p} />}
                </ParsedInput>
                <ParsedInput value={r.sleeps} format={(v) => (v === null ? "" : String(v))} parse={parseCount} onValue={(sleeps) => upd({ rooms: swap(t.rooms, i, { sleeps }) })}>
                  {(p) => <CellInput aria-label={tl("Sleeps")} inputMode="numeric" {...p} />}
                </ParsedInput>
              </RowItem>
            ))}
          </RowTable>
          <div className="mt-4">
            <div className="mb-2 text-[13.5px] text-soft">{tl("Day by day")} <span className="text-dim">{tl("(optional)")}</span></div>
            {t.itinerary.map((d, i) => (
              <div key={i} className="flex items-center gap-3 border-t border-[rgba(255,255,255,0.06)] py-2">
                <input aria-label={tl("Days")} value={d.days} onChange={(e) => upd({ itinerary: swap(t.itinerary, i, { days: e.target.value }) })} placeholder="1" className="w-[54px] bg-transparent p-0 font-mono text-[12px] uppercase text-cyan outline-none placeholder:text-dim" />
                <CellInput aria-label={tl("What happens")} value={d.text} onChange={(e) => upd({ itinerary: swap(t.itinerary, i, { text: e.target.value }) })} />
                <button type="button" aria-label={`Remove day ${i + 1}`} onClick={() => upd({ itinerary: without(t.itinerary, i) })} className="cursor-pointer text-dim hover:text-frost"><ZIcon name="trash" size={15} /></button>
              </div>
            ))}
            <button type="button" onClick={() => upd({ itinerary: [...t.itinerary, { days: String(t.itinerary.length + 1), text: "" }] })} className="ml-[-10px] mt-2 inline-flex h-[34px] cursor-pointer items-center gap-[7px] rounded-[10px] px-[10px] text-[13.5px] text-mist hover:bg-[rgba(255,255,255,0.05)] hover:text-frost"><ZIcon name="plus" size={15} />{tl("Add a day")}</button>
          </div>
        </StepSection>
      )}

      {/* ---------------- 3 Prices ---------------- */}
      {form.current === 2 && (
        <StepSection title={tl("Prices & seasons")} description={tl("What Zeen quotes. Prices are per person unless you say otherwise.")}>
          <div className="mt-4 grid grid-cols-3 gap-[14px]">
            <Field label={tl("Price basis")}>{(fid) => <Select id={fid} value={t.priceBasis} onChange={(priceBasis) => upd({ priceBasis })} options={opts(PRICE_BASES, t.priceBasis)} />}</Field>
            <Field label={tl("Child age range")}>{(fid) => <Input id={fid} value={t.childAges} onChange={(e) => upd({ childAges: e.target.value })} />}</Field>
            <Field label={tl("Infants (under 2)")}>
              {(fid) => (
                <ParsedInput value={t.infantPrice} format={(v) => (v === null ? "" : v.toLocaleString("en-GB"))} parse={parseMoney} onValue={(infantPrice) => upd({ infantPrice })}>
                  {(p) => <MoneyInput id={fid} symbol={sym} {...p} />}
                </ParsedInput>
              )}
            </Field>
          </div>
          <RowTable className="mt-4" cols={SEASON_COLS} heads={["Season", "Dates", "Adult pp", "Child pp", "Single supp.", ""]} addLabel="Add season" onAdd={() => upd({ seasons: [...t.seasons, { name: "", dates: "", adult: null, child: null, single: null }] })}>
            {t.seasons.map((s, i) => (
              <RowItem key={i} cols={SEASON_COLS} removeLabel={`Remove season ${i + 1}`} onRemove={() => upd({ seasons: without(t.seasons, i) })}>
                <CellInput aria-label={tl("Season")} value={s.name} onChange={(e) => upd({ seasons: swap(t.seasons, i, { name: e.target.value }) })} />
                <CellInput aria-label={tl("Dates")} value={s.dates} onChange={(e) => upd({ seasons: swap(t.seasons, i, { dates: e.target.value }) })} />
                {(["adult", "child", "single"] as const).map((k) => (
                  <ParsedInput key={k} value={s[k]} format={money} parse={parseMoney} onValue={(v) => upd({ seasons: swap(t.seasons, i, { [k]: v }) })}>
                    {(p) => <CellInput aria-label={k === "adult" ? tl("Adult price") : k === "child" ? tl("Child price") : tl("Single supplement")} tone={k === "adult" ? "mint" : "frost"} {...p} />}
                  </ParsedInput>
                ))}
              </RowItem>
            ))}
          </RowTable>
          <div className="mt-4 grid grid-cols-3 gap-[14px]">
            <Field label={tl("Deposit per person")}>
              {(fid) => (
                <ParsedInput value={t.deposit} format={(v) => (v === null ? "" : v.toLocaleString("en-GB"))} parse={parseMoney} onValue={(deposit) => upd({ deposit })}>
                  {(p) => <MoneyInput id={fid} symbol={sym} {...p} />}
                </ParsedInput>
              )}
            </Field>
            <Field label={tl("Balance due")}>{(fid) => <Select id={fid} value={t.balanceDue} onChange={(balanceDue) => upd({ balanceDue })} options={opts(BALANCE_DUE, t.balanceDue)} />}</Field>
            <Field label={tl("Show “from” price as")}>{(fid) => <Select id={fid} value={t.fromPriceAs} onChange={(fromPriceAs) => upd({ fromPriceAs })} options={opts(FROM_PRICE_AS, t.fromPriceAs)} />}</Field>
          </div>
          <div className="mt-[10px]">
            <ToggleRow box="content" title={tl("Prices include flights")} description={tl("Zeen says “with flights” in every quote")} checked={t.includesFlights} onChange={(includesFlights) => upd({ includesFlights })} />
            <ToggleRow box="content" title={tl("Ask the team before quoting groups of 8+")} checked={t.askTeamGroups} onChange={(askTeamGroups) => upd({ askTeamGroups })} />
          </div>
        </StepSection>
      )}

      {/* ---------------- 4 Flights & dates ---------------- */}
      {form.current === 3 && (
        <StepSection title={tl("Flights & dates")} description={tl("Where they fly from and when.")}>
          <div className="mt-4">
            <div className="mb-2 text-[13.5px] text-soft" id="trip-airports">{tl("Departure airports")}</div>
            <div role="group" aria-labelledby="trip-airports" className="flex flex-wrap gap-2">
              {[...AIRPORTS, ...t.airports.filter((a) => !(AIRPORTS as readonly string[]).includes(a))].map((a) => <PickChip key={a} label={a} on={t.airports.includes(a)} onClick={() => upd({ airports: toggle(t.airports, a) })} />)}
            </div>
          </div>
          <div className="mt-4 grid grid-cols-2 gap-[14px]">
            <Field label={tl("Airline and flights")}>{(fid) => <Input id={fid} value={t.airline} onChange={(e) => upd({ airline: e.target.value })} />}</Field>
            <Field label={tl("Baggage")}>{(fid) => <Input id={fid} placeholder={tl("e.g. 23kg hold + 7kg cabin")} value={t.baggage} onChange={(e) => upd({ baggage: e.target.value })} />}</Field>
          </div>
          <Segmented className="mt-4" aria-label={tl("When it runs")} value={t.departureMode} onChange={(departureMode) => upd({ departureMode })} options={[{ value: "fixed", label: "Fixed departures" }, { value: "any", label: "Any date" }, { value: "request", label: "On request" }]} />
          {t.departureMode === "fixed" && (
            <RowTable className="mt-4" cols={DEPARTURE_COLS} heads={["Departure date", "From", "Seats left", "Status", ""]} addLabel="Add departure" onAdd={() => upd({ departures: [...t.departures, { date: "", from: "", seats: null }] })}>
              {t.departures.map((d, i) => {
                const s = seatStatus(d.seats);
                return (
                  <RowItem key={i} cols={DEPARTURE_COLS} removeLabel={`Remove departure ${i + 1}`} onRemove={() => upd({ departures: without(t.departures, i) })}>
                    <CellInput aria-label={tl("Departure date")} placeholder={tl("14 Jun 2027")} value={d.date} onChange={(e) => upd({ departures: swap(t.departures, i, { date: e.target.value }) })} />
                    <CellInput aria-label={tl("Departs from")} value={d.from} onChange={(e) => upd({ departures: swap(t.departures, i, { from: e.target.value }) })} />
                    <ParsedInput value={d.seats} format={(v) => (v === null ? "" : String(v))} parse={parseCount} onValue={(seats) => upd({ departures: swap(t.departures, i, { seats }) })}>
                      {(p) => <CellInput aria-label={tl("Seats left")} inputMode="numeric" {...p} />}
                    </ParsedInput>
                    <span><Pill color={s === "available" ? "#3DDC97" : s === "few" ? "#FFD27A" : "#FF9BB0"} dot>{s === "available" ? tl("Available") : s === "few" ? tl("Few left") : tl("Sold out")}</Pill></span>
                  </RowItem>
                );
              })}
            </RowTable>
          )}
          {t.departureMode !== "fixed" && <Hint className="mt-4">{t.departureMode === "any" ? tl("Zeen tells customers they can pick any date, and asks for theirs.") : tl("Zeen tells customers the team will confirm dates, and hands the chat over.")}</Hint>}
        </StepSection>
      )}

      {/* ---------------- 5 Included ---------------- */}
      {form.current === 4 && (
        <StepSection title={tl("What's included")} description={tl("Tap once for included, twice for not included.")} aside={<div className="flex gap-2"><Pill color="#3DDC97" dot>{included} {tl("included")}</Pill><Pill color="#FF9BB0" dot>{excluded} {tl("not")}</Pill></div>}>
          <div className="mt-4 flex flex-wrap items-center gap-2">
            {t.included.map((x) => <Chip key={x.label} label={x.label} state={x.state} onClick={() => upd({ included: t.included.map((y) => (y.label === x.label ? { ...y, state: nextChipState(y.state) } : y)) })} />)}
            {adding ? (
              <Input autoFocus aria-label={tl("Your own item")} value={custom} onChange={(e) => setCustom(e.target.value)} onBlur={addCustom} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addCustom(); } if (e.key === "Escape") { setCustom(""); setAdding(false); } }} className="h-10! w-[200px] rounded-full! text-[14px]!" placeholder={tl("e.g. Ski pass")} />
            ) : (
              <AddChip onClick={() => setAdding(true)}>{tl("+ Add your own")}</AddChip>
            )}
          </div>
          <div className="mt-[22px] text-[13.5px] text-soft">{tl("Optional extras customers can add")}</div>
          <RowTable className="mt-4" cols={EXTRA_COLS} heads={["Extra", "Price", "Per", ""]} addLabel="Add extra" onAdd={() => upd({ extras: [...t.extras, { name: "", price: null, per: "Person" }] })}>
            {t.extras.map((x, i) => (
              <RowItem key={i} cols={EXTRA_COLS} removeLabel={`Remove extra ${i + 1}`} onRemove={() => upd({ extras: without(t.extras, i) })}>
                <CellInput aria-label={tl("Extra")} value={x.name} onChange={(e) => upd({ extras: swap(t.extras, i, { name: e.target.value }) })} />
                <ParsedInput value={x.price} format={money} parse={parseMoney} onValue={(price) => upd({ extras: swap(t.extras, i, { price }) })}>
                  {(p) => <CellInput aria-label={tl("Price")} tone="mint" {...p} />}
                </ParsedInput>
                <Select aria-label={tl("Per")} value={x.per} onChange={(per) => upd({ extras: swap(t.extras, i, { per }) })} options={opts(EXTRA_PER, x.per)} />
              </RowItem>
            ))}
          </RowTable>
        </StepSection>
      )}

      {/* ---------------- 6 Rules ---------------- */}
      {form.current === 5 && (
        <StepSection title={tl("Rules & handoff")} description={tl("Limits, policies and when your team should take over.")}>
          <div className="mt-4 grid grid-cols-3 gap-[14px]">
            {(["minTravellers", "maxTravellers"] as const).map((k) => (
              <Field key={k} label={k === "minTravellers" ? tl("Min travellers") : tl("Max travellers")}>
                {(fid) => (
                  <ParsedInput value={t[k]} format={(v) => (v === null ? "" : String(v))} parse={parseCount} onValue={(v) => upd({ [k]: v })}>
                    {(p) => <Input id={fid} inputMode="numeric" {...p} />}
                  </ParsedInput>
                )}
              </Field>
            ))}
            <Field label={tl("Book at least")}>{(fid) => <Select id={fid} value={t.bookAtLeast} onChange={(bookAtLeast) => upd({ bookAtLeast })} options={opts(BOOK_AT_LEAST, t.bookAtLeast)} />}</Field>
          </div>
          <div className="mt-4 grid grid-cols-2 gap-[14px]">
            <Field label={tl("Cancellation policy")} hint={faqs.length === 0 ? tl("Add a cancellation FAQ in FAQs & policies and it will appear here.") : undefined}>
              {(fid) => <Select id={fid} value={t.cancellationRef ?? ""} onChange={(v) => upd({ cancellationRef: v || null })} placeholder={tl("Not set")} options={[{ value: "", label: "Not set" }, ...faqs.map((f) => ({ value: f.id, label: `${f.title} (from FAQs)` }))]} />}
            </Field>
            <Field label={tl("Passport / visa note")} hint={infos.length === 0 ? tl("Add a Visas card in General info and it will appear here.") : undefined}>
              {(fid) => <Select id={fid} value={t.visaRef ?? ""} onChange={(v) => upd({ visaRef: v || null })} placeholder={tl("Not set")} options={[{ value: "", label: "Not set" }, ...infos.map((f) => ({ value: f.id, label: `${f.title} (General info)` }))]} />}
            </Field>
          </div>
          <Field className="mt-4" label={<>{tl("Notes for Zeen")} <span className="text-dim">{tl("(optional)")}</span></>} hint={tl("Zeen follows these, and never repeats them word for word.")}>{(fid) => <Textarea id={fid} value={t.notes} onChange={(e) => upd({ notes: e.target.value })} />}</Field>
          <div className="mt-[10px]">
            <ToggleRow box="content" title={tl("Hand off room-upgrade and special-room requests")} checked={t.handoffSpecialRooms} onChange={(handoffSpecialRooms) => upd({ handoffSpecialRooms })} />
            <ToggleRow box="content" title={tl("Hand off every enquiry for this trip")} checked={t.handoffAll} onChange={(handoffAll) => upd({ handoffAll })} />
          </div>
        </StepSection>
      )}
    </>
  );

  return (
    <div>
      <nav aria-label={tl("Breadcrumb")} className="mb-3 flex items-center gap-2 text-[13.5px] text-dim">
        <Link href={`/zeen/${agencyId}/kb`} className="text-mist no-underline">{tl("Knowledge base")}</Link>
        <span>/</span>
        <Link href={`/zeen/${agencyId}/kb?tab=trips`} className="text-mist no-underline">{tl("Trips")}</Link>
        <span>/</span>
        <span className="text-frost">{id ? tl("Edit trip") : tl("New trip")}</span>
      </nav>
      <PageHeader
        title={id ? tl("Edit trip") : tl("Add a trip")}
        subtitle={tl("Everything Zeen needs to quote this trip correctly. Fill in what you know.")}
        actions={
          <>
            <GlassButton href={`/zeen/${agencyId}/kb?tab=trips`}>{tl("Cancel")}</GlassButton>
            <GlassButton disabled={busy !== null} onClick={() => save(false)}>{live ? tl("Move to drafts") : tl("Save draft")}</GlassButton>
            <PrimaryButton disabled={busy !== null} onClick={() => save(true)}>
              <ZIcon name="check" size={16} strokeWidth={2.4} />
              {busy === "publish" ? tl("Saving...") : live ? tl("Save changes") : tl("Publish trip")}
            </PrimaryButton>
          </>
        }
      />
      {note?.kind === "error" && <div role="alert" className="mb-4 rounded-[14px] border border-[rgba(255,155,176,0.4)] bg-[rgba(255,92,122,0.08)] px-4 py-3 text-[14px] text-ember-text">{note.text}</div>}
      <div className="grid grid-cols-[minmax(0,1fr)_350px] items-start gap-5">
        <div className="min-w-0">
          <StepForm steps={steps} current={form.current} onStepChange={form.go} idBase="trip" finalLabel={live ? "Save changes" : "Publish trip"} onFinal={() => save(true)} finalBusy={busy !== null}>
            {parts}
          </StepForm>
          <Hint className="mt-3 text-center" aria-live="polite">
            {live ? tl("Changes go live when you save.") : note?.kind === "saving" ? tl("Saving...") : note?.kind === "saved" ? tl("Draft saved. You can publish at any step; Zeen uses it as soon as it's live.") : tl("Saved as you go. You can publish at any step; Zeen uses it as soon as it's live.")}
          </Hint>
          {id && (
            <div className="mt-1 flex justify-center">
              <ConfirmRemove title={tl("Remove this trip?")} description={tl("Zeen will stop using it straight away. This cannot be undone.")} onConfirm={async () => { await deleteTripAction(agencyId, id); router.push(`/zeen/${agencyId}/kb?tab=trips`); router.refresh(); }} />
            </div>
          )}
        </div>

        <aside className="sticky top-5">
          <MonoLabel className="mb-[10px]">{tl("Live preview")}</MonoLabel>
          <Card className="overflow-hidden">
            <TripCover types={t.types} label={t.types.join(" · ") || tl("Trip")} status={live ? tripAvailability(t) : "draft"} destination={t.destination || "Destination"} cover={t.cover} />
            <div className="px-4 py-[14px]">
              <div className="text-[16.5px] font-semibold">{t.name || tl("Trip name")}</div>
              <div className="mt-1 flex items-baseline gap-[6px]">
                <span className="text-[22px] font-semibold text-mint-text">{from !== null ? `from ${formatMoney(from, currency)}` : tl("No price yet")}</span>
                {from !== null && <span className="text-[12px] text-dim">pp{t.nights ? ` · ${nightsLabel(t.nights)}` : ""}</span>}
              </div>
              <div className="mt-2 border-t border-[rgba(255,255,255,0.06)] pt-2 text-[12.5px] text-mist">{[tripSummaryLine(t), next ? `next ${shortDay(next.date)}` : ""].filter(Boolean).join(" · ") || tl("Nothing else yet")}</div>
            </div>
          </Card>

          <MonoLabel className="mb-[10px] mt-[18px]">{tl("How Zeen will answer")}</MonoLabel>
          <div className="rounded-[18px] border border-[rgba(255,255,255,0.07)] bg-[rgba(255,255,255,0.02)] p-[14px]">
            <div className="max-w-[82%] rounded-[14px_14px_14px_4px] bg-[#161821] px-[13px] py-[10px] text-[13.5px]">{preview.question}</div>
            <div className="ml-auto mt-2 max-w-[92%] rounded-[14px_14px_4px_14px] border border-[rgba(61,220,151,0.3)] bg-[rgba(61,220,151,0.10)] px-[13px] py-[11px] text-[13.5px] leading-[1.55]">
              {preview.bold ? <>{preview.answer.split(preview.bold)[0]}<b className="text-mint-text">{preview.bold}</b>{preview.answer.split(preview.bold).slice(1).join(preview.bold)}</> : preview.answer}
            </div>
            <Hint>{tl("An example. Zeen writes each reply itself from what you enter.")}</Hint>
          </div>

          <Card className="mt-4 px-5 py-[18px]">
            <div className="flex justify-between">
              <MonoLabel>{tl("Zeen can answer")}</MonoLabel>
              <span className="font-mono text-[12px] text-mist">{doneCount} of {coverage.length}</span>
            </div>
            <div className="mb-2 mt-3 h-[6px] overflow-hidden rounded-[3px] bg-[rgba(255,255,255,0.07)]">
              <div className="h-full bg-[linear-gradient(90deg,#5CC8FF,#3DDC97)]" style={{ width: `${(doneCount / coverage.length) * 100}%` }} />
            </div>
            <ul className="m-0 grid list-none grid-cols-2 gap-x-3 gap-y-[2px] p-0">
              {coverage.map((c) => (
                <li key={c.label} className="flex min-w-0 items-center gap-2 py-1 text-[13px]">
                  <span className={cx("inline-flex size-4 shrink-0 items-center justify-center rounded-[8px]", c.done ? "bg-mint text-void" : "border border-[rgba(255,255,255,0.22)]")}>{c.done && <ZIcon name="check" size={10} strokeWidth={3} />}</span>
                  <span className={c.done ? "text-soft" : "text-dim"}>{c.label}</span>
                </li>
              ))}
            </ul>
          </Card>
        </aside>
      </div>
    </div>
  );
}
