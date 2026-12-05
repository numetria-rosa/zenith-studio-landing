"use client";

import Link from "next/link";
import { plural as pluralOf } from "@/lib/whatsapp-umrah/plural";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { AddChip, Card, Field, GlassButton, Hint, Input, MoneyInput, MonoLabel, ParsedInput, Pill, PrimaryButton, Select, Stepper, ZIcon, cx } from "@/components/zeen";
import { COVER_DOTS, tripGradient } from "@/lib/zeen/kb/look";
import { formatMoney, parseMoney, symbolFor, type Currency } from "@/lib/zeen/kb/money";
import { GROUPS, GROUP_COLOR, includedLabels, packagePreview, perPayingPerson, travellers, whoShort, type Group, type PackageFields } from "@/lib/zeen/kb/package";
import { nightsLabel, type TripFields } from "@/lib/zeen/kb/trip";
import { savePackageAction } from "./actions";
import { useT } from "@/components/wa/i18n";

export type PackageCardData = { id: string; status: "DRAFT" | "LIVE"; fields: PackageFields; trip: { id: string; title: string; fields: TripFields } | null };
export type TripChoice = { id: string; title: string; fields: TripFields };

const GROUP_FALLBACK_TYPE: Record<Group, string> = { Couple: "Honeymoon", Family: "Family", Friends: "Ski", Group: "Cruise" };

/** The Packages tab: the package cards, and on the right a quick editor for the one you pick (the full six-step form is "New package" / opening a card's Full form). */
export function PackagesTab({ agencyId, currency, packages, trips }: { agencyId: string; currency: Currency; packages: PackageCardData[]; trips: TripChoice[] }) {
  const tl = useT();
  const [selId, setSelId] = useState(packages[0]?.id ?? null);
  const sel = packages.find((x) => x.id === selId) ?? null;
  const money = (n: number | null) => (n === null ? "" : formatMoney(n, currency));

  return (
    <>
      <div className="mb-4 flex items-center gap-3 rounded-2xl border border-[rgba(92,200,255,0.22)] bg-[rgba(92,200,255,0.06)] px-[18px] py-[14px] text-[14px] text-soft">
        <ZIcon name="info" size={18} className="shrink-0 text-cyan" />
        <span>
          <b className="text-frost">{tl("Packages")}</b> {tl("are ready-made bundles with")} <b className="text-frost">{tl("one price for the whole group")}</b>{tl(". When a customer says “2 adults and 2 kids”, Zeen quotes the matching package first.")}
        </span>
      </div>
      <div className={cx("grid items-start gap-[18px]", sel ? "grid-cols-[minmax(0,1fr)_380px]" : "grid-cols-1")}>
        <div className={cx("grid gap-[14px]", sel ? "grid-cols-2" : "grid-cols-3")}>
          {packages.map((pk) => {
            const f = pk.fields;
            const per = perPayingPerson(f);
            const on = pk.id === selId;
            const types = pk.trip?.fields.types.length ? pk.trip.fields.types : [GROUP_FALLBACK_TYPE[f.group]];
            return (
              <button key={pk.id} type="button" onClick={() => setSelId(pk.id)} aria-pressed={on} aria-label={`Edit ${f.name}`} className={cx("block w-full cursor-pointer overflow-hidden rounded-[22px] border border-[rgba(255,255,255,0.09)] bg-card p-0 text-left text-frost shadow-[inset_0_1px_0_rgba(255,255,255,0.05)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan", on && "shadow-[0_0_0_2px_rgba(92,200,255,0.55),0_20px_50px_rgba(0,0,0,0.4)]!")}>
                <div className="relative box-border h-[72px] px-4 py-[14px]" style={{ background: tripGradient(types) }}>
                  <div className="absolute inset-0" style={{ backgroundImage: COVER_DOTS, backgroundSize: "14px 14px" }} />
                  <div className="relative flex items-center justify-between">
                    <Pill color={GROUP_COLOR[f.group]}>{f.group}</Pill>
                    {pk.status === "LIVE" ? <Pill color="#3DDC97" dot>{tl("Live")}</Pill> : <Pill color="#7D8392" dot>{tl("Draft")}</Pill>}
                  </div>
                </div>
                <div className="px-4 pb-4 pt-[14px]">
                  <div className="text-[16px] font-semibold">{f.name}</div>
                  <div className="mt-[3px] text-[12.5px] text-dim">{pk.trip ? `${pk.trip.title}${pk.trip.fields.nights ? ` · ${nightsLabel(pk.trip.fields.nights)}` : ""}` : tl("Custom package")}</div>
                  <div className="mt-[10px] flex items-baseline gap-2">
                    <span className="text-[24px] font-semibold tracking-[-0.02em] text-mint-text">{f.total === null ? tl("No price yet") : money(f.total)}</span>
                    {f.total !== null && <span className="text-[12.5px] text-mist">{tl("total")}</span>}
                  </div>
                  <div className="mt-[2px] font-mono text-[11.5px] text-dim">{whoShort(f)}{per !== null ? ` · ≈ ${money(per)} per person` : ""}</div>
                  <div className="mt-[10px] border-t border-[rgba(255,255,255,0.06)] pt-[10px] text-[12.5px] text-soft">{includedLabels(f).join(" · ") || tl("Nothing included yet")}</div>
                </div>
              </button>
            );
          })}
          <Link href={`/zeen/${agencyId}/kb/packages/new`} className="flex min-h-[250px] flex-col items-center justify-center gap-[10px] rounded-[22px] border border-dashed border-[rgba(255,255,255,0.18)] bg-[rgba(255,255,255,0.015)] text-[15px] text-soft no-underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan">
            <span className="inline-flex size-11 items-center justify-center rounded-[22px] border border-[rgba(61,220,151,0.4)] bg-[rgba(61,220,151,0.10)] text-mint-text"><ZIcon name="plus" size={20} /></span>
            {tl("New package")}
            <span className="text-[12.5px] text-dim">{tl("Couples, families, friends, groups")}</span>
          </Link>
        </div>
        {sel && <QuickEdit key={sel.id} agencyId={agencyId} currency={currency} pkg={sel} trips={trips} />}
      </div>
    </>
  );
}

/** The right-hand editor for the picked package: the things that change most often. Everything else stays as saved. */
function QuickEdit({ agencyId, currency, pkg, trips }: { agencyId: string; currency: Currency; pkg: PackageCardData; trips: TripChoice[] }) {
  const tl = useT();
  const router = useRouter();
  const [f, setF] = useState<PackageFields>(pkg.fields);
  const [busy, setBusy] = useState<"draft" | "publish" | null>(null);
  const [error, setError] = useState("");
  const [adding, setAdding] = useState(false);
  const [custom, setCustom] = useState("");
  const upd = (patch: Partial<PackageFields>) => setF((x) => ({ ...x, ...patch }));
  const trip = trips.find((t) => t.id === f.tripRef) ?? null;
  const per = perPayingPerson(f);
  const preview = packagePreview(f, trip?.fields ?? null, currency);
  const n = travellers(f);

  async function save(publish: boolean) {
    setBusy(publish ? "publish" : "draft");
    setError("");
    const r = await savePackageAction(agencyId, pkg.id, f, publish);
    setBusy(null);
    if (!r.ok) return setError(r.error);
    if (r.warning) return setError(r.warning);
    router.refresh();
  }
  const addCustom = () => {
    const label = custom.trim();
    if (label && !f.included.some((x) => x.label.toLowerCase() === label.toLowerCase())) upd({ included: [...f.included, { label, on: true }] });
    setCustom("");
    setAdding(false);
  };

  return (
    <Card as="aside" className="sticky top-5 p-[22px]">
      <div className="flex items-center justify-between">
        <MonoLabel>{tl("Edit package")}</MonoLabel>
        <Pill color="#3DDC97">{tl("Group price")}</Pill>
      </div>
      <Field className="mt-4" label={tl("Package name")}>{(id) => <Input id={id} value={f.name} onChange={(e) => upd({ name: e.target.value })} />}</Field>
      <Field className="mt-[14px]" label={tl("Based on trip")}>
        {(id) => <Select id={id} value={f.tripRef ?? ""} onChange={(v) => upd({ tripRef: v || null })} options={[{ value: "", label: "Custom package (no trip)" }, ...trips.map((t) => ({ value: t.id, label: `${t.title}${t.fields.nights ? ` · ${nightsLabel(t.fields.nights)}` : ""}` }))]} />}
      </Field>
      <div className="mt-[14px] text-[13.5px] text-soft" id={`qe-group-${pkg.id}`}>{tl("Who it’s for")}</div>
      <div role="radiogroup" aria-labelledby={`qe-group-${pkg.id}`} className="mt-2 flex gap-[6px]">
        {GROUPS.map((g) => {
          const on = f.group === g;
          return (
            <button key={g} type="button" role="radio" aria-checked={on} onClick={() => upd({ group: g })} className={cx("h-[38px] flex-1 cursor-pointer rounded-xl border text-[13.5px] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan", on ? "text-frost" : "border-[rgba(255,255,255,0.12)] bg-[rgba(255,255,255,0.03)] text-mist")} style={on ? { background: `${GROUP_COLOR[g]}22`, borderColor: GROUP_COLOR[g] } : undefined}>
              {g}
            </button>
          );
        })}
      </div>
      <div className="mt-3">
        {([["adults", "Adults", "12+", 1], ["children", "Children", f.childAges || "2–11", 0], ["infants", "Infants", "Under 2, travel free", 0]] as const).map(([k, title, hint, min]) => (
          <div key={k} className="flex items-center gap-3 border-t border-[rgba(255,255,255,0.06)] py-[10px]">
            <div className="flex-1">
              <div className="text-[14.5px]">{title}</div>
              <div className="text-[12px] text-dim">{hint}</div>
            </div>
            <Stepper label={title} value={f[k]} min={min} max={30} onChange={(v) => upd({ [k]: v })} />
          </div>
        ))}
      </div>
      <Field className="mt-[14px]" label={tl("Price for the whole group")}>
        {(id) => (
          <ParsedInput value={f.total} format={(v) => (v === null ? "" : String(v))} parse={parseMoney} onValue={(total) => upd({ total })}>
            {(x) => <MoneyInput id={id} symbol={symbolFor(currency)} size="lg" className="h-[54px]! text-[22px]!" {...x} />}
          </ParsedInput>
        )}
      </Field>
      <div className="mt-2 flex justify-between text-[13px] text-mist">
        <span>{pluralOf(tl, n, "traveller")}</span>
        <span>≈ <b className="text-frost">{per === null ? "–" : formatMoney(per, currency)}</b> {tl("per paying person")}</span>
      </div>
      <div className="mt-[14px] text-[13.5px] text-soft">{tl("Included in this package")}</div>
      <div className="mt-2 flex flex-wrap gap-[6px]">
        {f.included.filter((x) => x.on).map((x) => (
          <button key={x.label} type="button" aria-label={`Remove ${x.label}`} onClick={() => upd({ included: f.included.map((y) => (y.label === x.label ? { ...y, on: false } : y)) })} className="box-content inline-flex h-[30px] cursor-pointer items-center gap-[6px] rounded-full border border-[rgba(61,220,151,0.4)] bg-[rgba(61,220,151,0.10)] px-[10px] text-[13px] text-mint-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan">
            <ZIcon name="check" size={12} strokeWidth={2.6} />
            {x.label}
          </button>
        ))}
        {adding ? (
          <Input autoFocus aria-label={tl("Add an item")} value={custom} onChange={(e) => setCustom(e.target.value)} onBlur={addCustom} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addCustom(); } if (e.key === "Escape") { setCustom(""); setAdding(false); } }} className="h-[30px]! w-[150px] rounded-full! px-[10px]! text-[13px]!" />
        ) : (
          <AddChip size="sm" onClick={() => setAdding(true)}>{tl("+ Add")}</AddChip>
        )}
      </div>
      {f.included.some((x) => !x.on) && (
        <div className="mt-2 flex flex-wrap gap-[6px]">
          {f.included.filter((x) => !x.on).map((x) => (
            <button key={x.label} type="button" onClick={() => upd({ included: f.included.map((y) => (y.label === x.label ? { ...y, on: true } : y)) })} className="box-content inline-flex h-[30px] cursor-pointer items-center rounded-full border border-[rgba(255,255,255,0.12)] px-[10px] text-[13px] text-dim hover:text-frost focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan">
              {x.label}
            </button>
          ))}
        </div>
      )}
      <Field className="mt-[14px]" label={tl("Available")}>{(id) => <Input id={id} placeholder={tl("Apr – Oct 2027")} value={f.travelWindow} onChange={(e) => upd({ travelWindow: e.target.value })} />}</Field>
      <div className="mt-4 rounded-2xl border border-[rgba(255,255,255,0.07)] bg-[rgba(255,255,255,0.02)] p-[14px]">
        <MonoLabel className="text-[10px]!">{tl("How Zeen quotes it")}</MonoLabel>
        <div className="mt-[10px] rounded-[14px_14px_4px_14px] border border-[rgba(61,220,151,0.3)] bg-[rgba(61,220,151,0.10)] px-[13px] py-[11px] text-[13.5px] leading-[1.5]">{preview.answer}</div>
      </div>
      {error && <div role="alert" className="mt-3 rounded-xl border border-[rgba(255,155,176,0.4)] bg-[rgba(255,92,122,0.08)] px-3 py-2 text-[13px] text-ember-text">{tl(error)}</div>}
      <div className="mt-4 flex gap-2">
        <GlassButton className="flex-1" disabled={busy !== null} onClick={() => save(false)}>{pkg.status === "LIVE" ? tl("Move to drafts") : tl("Save draft")}</GlassButton>
        <PrimaryButton className="flex-1" disabled={busy !== null} onClick={() => save(true)}>
          <ZIcon name="check" size={16} strokeWidth={2.4} />
          {busy === "publish" ? tl("Saving...") : tl("Publish")}
        </PrimaryButton>
      </div>
      <Hint className="text-center">
        <Link href={`/zeen/${agencyId}/kb/packages/${pkg.id}/edit`} className="text-cyan-text no-underline">{tl("Open the full form")}</Link> {tl("for dates, deposit and more.")}
      </Hint>
    </Card>
  );
}
