"use client";

import Link from "next/link";
import { plural as pluralOf } from "@/lib/whatsapp-umrah/plural";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { AddChip, Card, Chip, Field, GlassButton, Hint, Input, MoneyInput, MonoLabel, PageHeader, ParsedInput, Pill, PrimaryButton, Segmented, Select, StepForm, StepSection, Stepper, Textarea, ToggleRow, ZIcon, cx, useStepForm, type StepDef, type ZIconName } from "@/components/zeen";
import { TripCover } from "@/components/zeen/kb/TripCover";
import { useDocEditor } from "@/components/zeen/useDocEditor";
import { formatMoney, parseCount, parseMoney, symbolFor, type Currency } from "@/lib/zeen/kb/money";
import { GROUPS, GROUP_COLOR, GROUP_HINT, ROOMS, SOLD_OUT, bookedSeparately, includedLabels, packageCoverage, packagePreview, packageStepsComplete, perPayingPerson, travellers, whoShort, whoText, withTrip, type Group, type PackageFields } from "@/lib/zeen/kb/package";
import { AIRPORTS, BALANCE_DUE, durationLabel, nightsLabel, type TripFields } from "@/lib/zeen/kb/trip";
import { ConfirmRemove } from "@/components/zeen/kb/parts";
import { deletePackageAction, savePackageAction } from "../actions";
import { useT } from "@/components/wa/i18n";

type TripOption = { id: string; title: string; fields: TripFields };
type Props = { agencyId: string; currency: Currency; initial: { id: string | null; status: "DRAFT" | "LIVE" | null; fields: PackageFields }; trips: TripOption[] };

const STEP_TITLES = ["Package", "Travellers", "Group price", "Dates", "Included", "Review"];
const GROUP_ICON: Record<Group, ZIconName> = { Couple: "flame", Family: "house", Friends: "people", Group: "people" };
const opts = <T extends string>(list: readonly T[], current?: string) => {
  const all: string[] = current && !(list as readonly string[]).includes(current) ? [current, ...list] : [...list];
  return all.map((v) => ({ value: v as T, label: v }));
};
const toWord = (n: number | null, noun: string) => (n === null ? "" : `${n} ${noun}`);

export function PackageEditor({ agencyId, currency, initial, trips }: Props) {
  const t = useT();
  const router = useRouter();
  const [p, setP] = useState<PackageFields>(initial.fields);
  const upd = (patch: Partial<PackageFields>) => setP((x) => ({ ...x, ...patch }));
  const form = useStepForm(STEP_TITLES.map((title) => ({ id: title, title, complete: false })), 0);
  const sym = symbolFor(currency);
  const money = (n: number | null) => (n === null ? "" : formatMoney(n, currency));
  const trip = trips.find((x) => x.id === p.tripRef) ?? null;
  const steps: StepDef[] = STEP_TITLES.map((title, i) => ({ id: title, title, complete: packageStepsComplete(p)[i] ?? false }));
  const { id, busy, note, live, saveNow } = useDocEditor({
    value: p,
    initialId: initial.id,
    initialStatus: initial.status,
    canSave: p.name.trim().length > 0,
    save: (docId, value, publish) => savePackageAction(agencyId, docId, value, publish),
    editPath: (docId) => `/zeen/${agencyId}/kb/packages/${docId}/edit`,
    doneHref: `/zeen/${agencyId}/kb?tab=packages`,
  });

  const per = perPayingPerson(p);
  const separate = bookedSeparately(p, trip?.fields ?? null);
  const included = includedLabels(p);
  const coverage = packageCoverage(p);
  const doneCount = coverage.filter((c) => c.done).length;
  const preview = packagePreview(p, trip?.fields ?? null, currency);
  const knownAirports: string[] = [...AIRPORTS];
  const airportOptions = [
    { value: "Same as trip", label: trip?.fields.airports.length ? `Same as trip (${trip.fields.airports.map((a) => a.replace(/^London /, "")).join(", ")})` : "Same as trip" },
    ...[...knownAirports, ...(p.airports !== "Same as trip" && !knownAirports.includes(p.airports) ? [p.airports] : [])].map((a) => ({ value: a, label: a })),
  ];
  const chooseTrip = (tripRef: string | null) => upd(withTrip(p, tripRef, trips.find((x) => x.id === tripRef)?.fields ?? null, trip?.fields ?? null));
  const [adding, setAdding] = useState(false);
  const [custom, setCustom] = useState("");
  const addCustom = () => {
    const label = custom.trim();
    if (label && !p.included.some((x) => x.label.toLowerCase() === label.toLowerCase())) upd({ included: [...p.included, { label, on: true }] });
    setCustom("");
    setAdding(false);
  };
  const who = (
    <>
      {([["adults", "Adults", "12 and over", 1], ["children", "Children", p.childAges || "2–11", 0], ["infants", "Infants", "Under 2", 0]] as const).map(([k, title, hint, min]) => (
        <div key={k} className="flex items-center gap-3 border-t border-[rgba(255,255,255,0.06)] py-3">
          <div className="flex-1">
            <div className="text-[14.5px]">{title}</div>
            <div className="text-[12px] text-dim">{hint}</div>
          </div>
          <Stepper label={title.toLowerCase()} value={p[k]} min={min} max={30} onChange={(v) => upd({ [k]: v })} />
        </div>
      ))}
    </>
  );

  const stepJump = (i: number) => (
    <button type="button" onClick={() => form.go(i)} className="cursor-pointer text-[13px] text-cyan-text">{t("Edit")}</button>
  );
  const reviewRows: [string, React.ReactNode, number][] = [
    ["Package", `${p.name || "Not named yet"} · ${p.group}`, 0],
    ["Trip", trip ? `${trip.title}${trip.fields.nights ? ` · ${nightsLabel(trip.fields.nights)}` : ""}` : "Custom package", 0],
    ["Group", `${whoText(p)} · ${p.rooms}`, 1],
    ["Price", p.total === null ? "Not set yet" : <><b className="text-mint-text">{money(p.total)}</b> {t("total")}{per !== null ? ` · ≈ ${money(per)} each` : ""}</>, 2],
    ["Deposit", p.deposit === null ? "Not set" : `${money(p.deposit)} · balance ${p.balanceDue.toLowerCase()}`, 2],
    ["Dates", [p.dateMode === "window" ? p.travelWindow : p.dates.join(", "), p.capacity !== null ? `${p.capacity} available` : ""].filter(Boolean).join(" · ") || "Not set", 3],
    ["Included", included.length ? included.join(", ") : "Nothing chosen", 4],
    ["Baggage", p.baggage || "Not set", 4],
  ];

  const parts = (
    <>
      {form.current === 0 && (
        <StepSection title={t("Package & trip")} description={t("A ready-made bundle with one price for the whole group.")}>
          <div className="mt-4 grid grid-cols-2 gap-[14px]">
            <Field label={t("Package name")}>{(fid) => <Input id={fid} value={p.name} onChange={(e) => upd({ name: e.target.value })} />}</Field>
            <Field
              label={t("Based on trip")}
              hint={<>Or <button type="button" onClick={() => chooseTrip(null)} className="cursor-pointer text-cyan-text">{t("build a custom package")}</button> {t("without a trip.")}</>}
            >
              {(fid) => <Select id={fid} value={p.tripRef ?? ""} onChange={(v) => chooseTrip(v || null)} placeholder={t("Custom package")} options={[{ value: "", label: "Custom package (no trip)" }, ...trips.map((x) => ({ value: x.id, label: `${x.title}${x.fields.nights ? ` · ${nightsLabel(x.fields.nights)}` : ""}` }))]} />}
            </Field>
          </div>
          <div className="mt-4">
            <div className="mb-2 text-[13.5px] text-soft" id="pkg-group">{t("Who it’s for")}</div>
            <div role="radiogroup" aria-labelledby="pkg-group" className="grid grid-cols-4 gap-[10px]">
              {GROUPS.map((g) => {
                const on = p.group === g;
                return (
                  <button key={g} type="button" role="radio" aria-checked={on} onClick={() => upd({ group: g })} className={cx("cursor-pointer rounded-2xl p-[14px] text-left text-frost focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan", on ? "border-[1.5px]" : "border border-[rgba(255,255,255,0.10)] bg-[rgba(255,255,255,0.02)]")} style={on ? { background: `${GROUP_COLOR[g]}1A`, borderColor: GROUP_COLOR[g] } : undefined}>
                    <ZIcon name={GROUP_ICON[g]} size={20} style={{ color: GROUP_COLOR[g] }} />
                    <div className="mt-[10px] text-[15px] font-semibold">{g}</div>
                    <div className="mt-[3px] text-[12.5px] text-mist">{GROUP_HINT[g]}</div>
                  </button>
                );
              })}
            </div>
          </div>
          <Field className="mt-4" label={t("Description")} hint={t("Zeen uses this to describe the package.")}>{(fid) => <Textarea id={fid} value={p.description} onChange={(e) => upd({ description: e.target.value })} />}</Field>
        </StepSection>
      )}

      {form.current === 1 && (
        <StepSection title={t("Travellers")} description={t("The group this price is for.")} aside={<Pill color="#5CC8FF" dot>{pluralOf(t, travellers(p), "traveller")}</Pill>}>
          <div className="mt-3">{who}</div>
          <div className="mt-4 grid grid-cols-2 gap-[14px]">
            <Field label={t("Rooms")}>{(fid) => <Select id={fid} value={p.rooms} onChange={(rooms) => upd({ rooms })} options={opts(ROOMS, p.rooms)} />}</Field>
            <Field label={t("Children's ages")}>{(fid) => <Input id={fid} value={p.childAges} onChange={(e) => upd({ childAges: e.target.value })} />}</Field>
          </div>
          <div className="mt-4">
            <div className="mb-2 text-[13.5px] text-soft">{t("If the group is different")}</div>
            <ToggleRow box="content" title={t("Let Zeen adjust the price for extra people")} description={t("Uses the prices below, then tells the team to confirm")} checked={p.adjustForExtra} onChange={(adjustForExtra) => upd({ adjustForExtra })} />
            {p.adjustForExtra && (
              <div className="mt-4 grid grid-cols-3 gap-[14px]">
                {([["extraAdult", "Each extra adult"], ["extraChild", "Each extra child"], ["extraInfant", "Each infant"]] as const).map(([k, label]) => (
                  <Field key={k} label={label}>
                    {(fid) => (
                      <ParsedInput value={p[k]} format={(v) => (v === null ? "" : v.toLocaleString("en-GB"))} parse={parseMoney} onValue={(v) => upd({ [k]: v })}>
                        {(x) => <MoneyInput id={fid} symbol={sym} {...x} />}
                      </ParsedInput>
                    )}
                  </Field>
                ))}
              </div>
            )}
          </div>
        </StepSection>
      )}

      {form.current === 2 && (
        <StepSection title={t("Group price")} description={t("One total for the whole group. Zeen quotes this first.")}>
          <div className="mt-4 grid grid-cols-2 items-stretch gap-4">
            <Field label={`Total for ${whoText(p)}`} hint={included.length ? `Includes ${included.map((x) => x.toLowerCase()).join(", ")}.` : undefined}>
              {(fid) => (
                <ParsedInput value={p.total} format={(v) => (v === null ? "" : v.toLocaleString("en-GB"))} parse={parseMoney} onValue={(total) => upd({ total })}>
                  {(x) => <MoneyInput id={fid} symbol={sym} size="lg" {...x} />}
                </ParsedInput>
              )}
            </Field>
            <div className="rounded-[18px] border border-[rgba(255,255,255,0.08)] bg-[rgba(255,255,255,0.02)] px-[18px] py-4">
              <MonoLabel className="text-[10px]!">{t("Breakdown")}</MonoLabel>
              <div className="flex justify-between py-[6px] text-[14px]"><span className="text-mist">{t("Per paying person")}</span><span className="font-mono">{per === null ? "–" : money(per)}</span></div>
              <div className="flex justify-between py-[6px] text-[14px]"><span className="text-mist">{t("Trip price if booked separately")}</span><span className="font-mono">{separate === null ? "–" : money(separate)}</span></div>
            </div>
          </div>
          <div className="mt-4 grid grid-cols-3 gap-[14px]">
            <Field label={t("Deposit for the group")}>
              {(fid) => (
                <ParsedInput value={p.deposit} format={(v) => (v === null ? "" : v.toLocaleString("en-GB"))} parse={parseMoney} onValue={(deposit) => upd({ deposit })}>
                  {(x) => <MoneyInput id={fid} symbol={sym} {...x} />}
                </ParsedInput>
              )}
            </Field>
            <Field label={t("Balance due")}>{(fid) => <Select id={fid} value={p.balanceDue} onChange={(balanceDue) => upd({ balanceDue })} options={opts(BALANCE_DUE, p.balanceDue)} />}</Field>
            <Field label={t("Price valid until")}>{(fid) => <Input id={fid} type="date" value={p.validUntil} onChange={(e) => upd({ validUntil: e.target.value })} style={{ colorScheme: "dark" }} />}</Field>
          </div>
          <div className="mt-[10px]">
            <ToggleRow box="content" title={t("Show it as a deal")} description={t("Zeen mentions the saving vs. booking separately")} checked={p.showAsDeal} onChange={(showAsDeal) => upd({ showAsDeal })} />
            <ToggleRow box="content" title={t("Mention per-person price too")} description={per !== null ? `“That's about ${money(per)} each”` : t("“That's about £… each”")} checked={p.mentionPerPerson} onChange={(mentionPerPerson) => upd({ mentionPerPerson })} />
          </div>
        </StepSection>
      )}

      {form.current === 3 && (
        <StepSection title={t("Dates & availability")} description={t("When the package can be booked.")}>
          <div className="mt-4 grid grid-cols-2 gap-[14px]">
            <Field label={t("Travel window")}>{(fid) => <Input id={fid} placeholder={t("1 Jul – 31 Aug 2027")} value={p.travelWindow} onChange={(e) => upd({ travelWindow: e.target.value })} />}</Field>
            <Field label={t("Departure airports")}>{(fid) => <Select id={fid} value={p.airports} onChange={(airports) => upd({ airports })} options={airportOptions} />}</Field>
          </div>
          <Segmented className="mt-4" aria-label={t("Dates")} value={p.dateMode} onChange={(dateMode) => upd({ dateMode })} options={[{ value: "window", label: "Any date in the window" }, { value: "specific", label: "Specific dates" }]} />
          {p.dateMode === "specific" && (
            <div className="mt-4">
              {p.dates.map((d, i) => (
                <div key={i} className="mb-2 flex items-center gap-[10px]">
                  <Input aria-label={`Departure date ${i + 1}`} placeholder={t("14 Jun 2027")} className="h-10! text-[14px]!" value={d} onChange={(e) => upd({ dates: p.dates.map((x, j) => (j === i ? e.target.value : x)) })} />
                  <button type="button" aria-label={`Remove date ${i + 1}`} onClick={() => upd({ dates: p.dates.filter((_, j) => j !== i) })} className="cursor-pointer text-dim hover:text-frost"><ZIcon name="trash" size={15} /></button>
                </div>
              ))}
              <button type="button" onClick={() => upd({ dates: [...p.dates, ""] })} className="ml-[-10px] inline-flex h-[34px] cursor-pointer items-center gap-[7px] rounded-[10px] px-[10px] text-[13.5px] text-mist hover:bg-[rgba(255,255,255,0.05)] hover:text-frost"><ZIcon name="plus" size={15} />{t("Add a date")}</button>
            </div>
          )}
          <div className="mt-4 grid grid-cols-2 gap-[14px]">
            <Field label={t("How many can be sold")}>
              {(fid) => (
                <ParsedInput value={p.capacity} format={(v) => toWord(v, "packages")} parse={(s) => parseCount(s.replace(/[^\d]/g, ""))} onValue={(capacity) => upd({ capacity })}>
                  {(x) => <Input id={fid} inputMode="numeric" {...x} />}
                </ParsedInput>
              )}
            </Field>
            <Field label={t("Status when sold out")}>{(fid) => <Select id={fid} value={p.soldOut} onChange={(soldOut) => upd({ soldOut })} options={opts(SOLD_OUT, p.soldOut)} />}</Field>
          </div>
          <div className="mt-[10px]">
            <ToggleRow
              box="content"
              title={t("Live now")}
              description={p.name.trim() ? undefined : t("Give the package a name first")}
              checked={live}
              onChange={(on) => { if (p.name.trim()) void saveNow(on, true); }}
            />
          </div>
        </StepSection>
      )}

      {form.current === 4 && (
        <StepSection title={t("What's included")} description={t("Everything the group price covers.")}>
          <div className="mt-4 flex flex-wrap items-center gap-2">
            {p.included.map((x) => <Chip key={x.label} size="package" label={x.label} state={x.on ? "included" : "unset"} onClick={() => upd({ included: p.included.map((y) => (y.label === x.label ? { ...y, on: !y.on } : y)) })} />)}
            {adding ? (
              <Input autoFocus aria-label={t("Your own item")} value={custom} onChange={(e) => setCustom(e.target.value)} onBlur={addCustom} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addCustom(); } if (e.key === "Escape") { setCustom(""); setAdding(false); } }} className="h-9! w-[200px] rounded-full! text-[13.5px]!" placeholder={t("e.g. Fast pass")} />
            ) : (
              <AddChip onClick={() => setAdding(true)}>{t("+ Add your own")}</AddChip>
            )}
          </div>
          <Field className="mt-4" label={t("Baggage")} hint={p.baggage && p.baggage === trip?.fields.baggage ? t("Filled in from the trip. Change it if this package is different.") : t("What each person can bring.")}>{(fid) => <Input id={fid} maxLength={200} placeholder={t("e.g. 23kg hold + 7kg cabin")} value={p.baggage} onChange={(e) => upd({ baggage: e.target.value })} />}</Field>
          <Field className="mt-4" label={t("Not included")} hint={t("Zeen will say these clearly so there are no surprises.")}>{(fid) => <Input id={fid} value={p.notIncluded} onChange={(e) => upd({ notIncluded: e.target.value })} />}</Field>
        </StepSection>
      )}

      {form.current === 5 && (
        <StepSection title={t("Review")} description={t("Check everything before it goes live.")}>
          <div className="mt-3">
            {reviewRows.map(([label, value, step]) => (
              <div key={label} className="flex gap-[14px] border-t border-[rgba(255,255,255,0.06)] py-3 text-[14px]">
                <span className="w-[150px] text-mist">{label}</span>
                <span className="flex-1">{value}</span>
                {stepJump(step)}
              </div>
            ))}
          </div>
        </StepSection>
      )}
    </>
  );

  const publishLabel = live ? "Save changes" : "Publish package";
  return (
    <div>
      <nav aria-label={t("Breadcrumb")} className="mb-3 flex items-center gap-2 text-[13.5px] text-dim">
        <Link href={`/zeen/${agencyId}/kb`} className="text-mist no-underline">{t("Knowledge base")}</Link>
        <span>/</span>
        <Link href={`/zeen/${agencyId}/kb?tab=packages`} className="text-mist no-underline">{t("Packages")}</Link>
        <span>/</span>
        <span className="text-frost">{id ? t("Edit package") : t("New package")}</span>
      </nav>
      <PageHeader
        title={id ? t("Edit package") : t("New package")}
        subtitle={t("A bundle for couples, families, friends or groups, with one price for everyone.")}
        actions={
          <>
            <GlassButton href={`/zeen/${agencyId}/kb?tab=packages`}>{t("Cancel")}</GlassButton>
            <GlassButton disabled={busy !== null} onClick={() => saveNow(false)}>{live ? t("Move to drafts") : t("Save draft")}</GlassButton>
            <PrimaryButton disabled={busy !== null} onClick={() => saveNow(true)}>
              <ZIcon name="check" size={16} strokeWidth={2.4} />
              {busy === "publish" ? t("Saving...") : publishLabel}
            </PrimaryButton>
          </>
        }
      />
      {note?.kind === "error" && <div role="alert" className="mb-4 rounded-[14px] border border-[rgba(255,155,176,0.4)] bg-[rgba(255,92,122,0.08)] px-4 py-3 text-[14px] text-ember-text">{note.text}</div>}
      <div className="grid grid-cols-[minmax(0,1fr)_350px] items-start gap-5">
        <div className="min-w-0">
          <StepForm steps={steps} current={form.current} onStepChange={form.go} idBase="package" finalLabel={publishLabel} onFinal={() => saveNow(true)} finalBusy={busy !== null}>
            {parts}
          </StepForm>
          <Hint className="mt-3 text-center" aria-live="polite">
            {live ? t("Changes go live when you save.") : note?.kind === "saving" ? t("Saving...") : note?.kind === "saved" ? t("Draft saved. You can publish at any step; Zeen uses it as soon as it's live.") : t("Saved as you go. You can publish at any step; Zeen uses it as soon as it's live.")}
          </Hint>
          {id && (
            <div className="mt-1 flex justify-center">
              <ConfirmRemove title={t("Remove this package?")} description={t("Zeen will stop using it straight away. This cannot be undone.")} onConfirm={async () => { await deletePackageAction(agencyId, id); router.push(`/zeen/${agencyId}/kb?tab=packages`); router.refresh(); }} />
            </div>
          )}
        </div>

        <aside className="sticky top-5">
          <MonoLabel className="mb-[10px]">{t("Live preview")}</MonoLabel>
          <Card className="overflow-hidden">
            <TripCover types={trip?.fields.types.length ? trip.fields.types : [p.group === "Couple" ? "Honeymoon" : p.group === "Family" ? "Family" : p.group === "Friends" ? "Ski" : "Cruise"]} label={p.group} status={live ? "available" : "draft"} statusText={live ? "Live" : undefined} destination={trip ? `${trip.title}${trip.fields.nights ? ` · ${durationLabel(trip.fields.nights, "nights")}` : ""}` : "Custom package"} />
            <div className="px-4 py-[14px]">
              <div className="text-[16.5px] font-semibold">{p.name || t("Package name")}</div>
              <div className="mt-1 flex items-baseline gap-[6px]">
                <span className="text-[22px] font-semibold text-mint-text">{p.total === null ? t("No price yet") : money(p.total)}</span>
                {p.total !== null && <span className="text-[12px] text-dim">{t("total ·")} {whoShort(p).replace(/ · /g, " · ")}</span>}
              </div>
              <div className="mt-2 border-t border-[rgba(255,255,255,0.06)] pt-2 text-[12.5px] text-mist">{included.slice(0, 3).join(" · ") || t("Nothing included yet")}</div>
            </div>
          </Card>

          <MonoLabel className="mb-[10px] mt-[18px]">{t("How Zeen will answer")}</MonoLabel>
          <div className="rounded-[18px] border border-[rgba(255,255,255,0.07)] bg-[rgba(255,255,255,0.02)] p-[14px]">
            <div className="max-w-[82%] rounded-[14px_14px_14px_4px] bg-[#161821] px-[13px] py-[10px] text-[13.5px]">{preview.question}</div>
            <div className="ml-auto mt-2 max-w-[92%] rounded-[14px_14px_4px_14px] border border-[rgba(61,220,151,0.3)] bg-[rgba(61,220,151,0.10)] px-[13px] py-[11px] text-[13.5px] leading-[1.55]">
              {preview.bold ? <>{preview.answer.split(preview.bold)[0]}<b className="text-mint-text">{preview.bold}</b>{preview.answer.split(preview.bold).slice(1).join(preview.bold)}</> : preview.answer}
            </div>
            <Hint>{t("An example. Zeen writes each reply itself from what you enter.")}</Hint>
          </div>

          <Card className="mt-4 px-5 py-[18px]">
            <div className="flex justify-between">
              <MonoLabel>{t("Zeen can answer")}</MonoLabel>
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

