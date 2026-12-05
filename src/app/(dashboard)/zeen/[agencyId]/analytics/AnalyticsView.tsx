import Link from "next/link";
import { plural as pluralOf } from "@/lib/whatsapp-umrah/plural";
import type { ReactNode } from "react";
import { Avatar, Card, MonoLabel, PageHeader, ZIcon, cx } from "@/components/zeen";
import { RANGES, type Range } from "@/lib/zeen/analytics";
import type { loadAnalytics } from "@/lib/zeen/analytics-data";
import { formatMoney, symbolFor } from "@/lib/zeen/kb/money";
import { shortMoney } from "@/lib/zeen/leads";
import { getT } from "@/lib/whatsapp-umrah/ui-lang-server";

export type AnalyticsData = Awaited<ReturnType<typeof loadAnalytics>>;

const FUNNEL = [["Enquiries", "#5CC8FF"], ["Qualified", "#C7B0FF"], ["Quote sent", "#FFD27A"], ["Deposit paid", "#3DDC97"], ["Booked", "#7FF0BD"]] as const;

const delta = (tl: (s: string) => string, c: { up: boolean; percent: number } | null, suffix = "") => (c ? { text: `${c.up ? "▲" : "▼"} ${c.percent}%${suffix}`, tone: c.up ? "text-mint-text" : "text-ember-text" } : { text: tl("No earlier data"), tone: "text-dim" });

function Kpi({ label, value, note }: { label: string; value: ReactNode; note: { text: string; tone: string } }) {
  return (
    <Card className="rounded-[20px]! p-[18px]">
      <div className="text-[13px] text-mist">{label}</div>
      <div className="mt-2 text-[30px] font-semibold tracking-[-0.03em]">{value}</div>
      <div className={cx("mt-1 font-mono text-[11.5px] uppercase", note.tone)}>{note.text}</div>
    </Card>
  );
}

const wait = (seconds: number) => (seconds < 60 ? `${Math.max(1, Math.round(seconds))} seconds` : `${Math.round(seconds / 60)} minutes`);
const minutes = (m: number | null) => (m === null ? "–" : m < 60 ? `${Math.max(1, Math.round(m))} min` : `${Math.round(m / 60)} h`);

export async function AnalyticsView({ base, range, data: d }: { base: string; range: Range; data: AnalyticsData }) {
  const tl = await getT();
  const k = d.kpis;
  const peak = Math.max(1, ...d.hourly);
  const top = Math.max(1, d.funnel[0]!);
  const points = k.conversion.points;
  return (
    <div>
      <PageHeader
        title={tl("Analytics")}
        subtitle={<>{tl("What Zeen is bringing in.")} <span className="text-dim">{tl("Last")} {range} {tl("days")}</span></>}
        actions={
          <nav aria-label={tl("Period")} className="flex gap-1 rounded-xl border border-[rgba(255,255,255,0.08)] bg-[rgba(255,255,255,0.03)] p-1">
            {RANGES.map((r) => (
              <Link key={r} href={`${base}/analytics?range=${r}`} aria-current={r === range ? "page" : undefined} className={cx("inline-flex h-8 items-center rounded-[9px] px-[13px] text-[13px] no-underline focus-visible:outline-2 focus-visible:outline-cyan", r === range ? "bg-[rgba(255,255,255,0.09)] text-frost" : "text-mist")}>{r} {tl("days")}</Link>
            ))}
          </nav>
        }
      />
      <div className="grid grid-cols-5 gap-3">
        <Kpi label={tl("Enquiries")} value={k.enquiries.value.toLocaleString("en-GB")} note={delta(tl, k.enquiries.change, " " + tl("vs prev"))} />
        <Kpi label={tl("Quotes sent")} value={k.quotes.value} note={delta(tl, k.quotes.change)} />
        <Kpi label={tl("Bookings")} value={k.bookings.value} note={delta(tl, k.bookings.change)} />
        <Kpi label={tl("Enquiry → booking")} value={k.conversion.value === null ? "–" : `${Math.round(k.conversion.value * 10) / 10}%`} note={points === null ? { text: tl("No earlier data"), tone: "text-dim" } : { text: `${points >= 0 ? "▲" : "▼"} ${Math.abs(points)} pts`, tone: points >= 0 ? "text-mint-text" : "text-ember-text" }} />
        <Kpi label={tl("Booked value")} value={shortMoney(k.bookedValue, symbolFor(d.currency))} note={{ text: tl("On booked leads"), tone: "text-cyan-text" }} />
      </div>

      <div className="mt-4 grid grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)] gap-4">
        <Card className="px-[22px] py-5">
          <MonoLabel className="mb-[10px]">{tl("From enquiry to booking")}</MonoLabel>
          {FUNNEL.map(([label, color], i) => (
            <div key={label} className="grid grid-cols-[110px_minmax(0,1fr)_70px] items-center gap-3 py-2">
              <span className="text-[14px] text-soft">{tl(label)}</span>
              <div className="h-[30px] rounded-lg bg-[rgba(255,255,255,0.04)]">
                <div className="h-full rounded-lg" style={{ width: `${(d.funnel[i]! / top) * 100}%`, background: `linear-gradient(90deg, ${color}CC, ${color}66)` }} />
              </div>
              <span className="text-right font-mono text-[13px]">{d.funnel[i]}</span>
            </div>
          ))}
          <div className="mt-2 text-[12px] text-dim">{tl("Follows the people who first got in touch in this period.")}</div>
        </Card>
        <Card className="px-[22px] py-5">
          <MonoLabel>{tl("Enquiries by trip type")}</MonoLabel>
          {d.types.length === 0 ? (
            <div className="mt-4 text-[13.5px] text-dim">{tl("Trip types appear here as customers say what they’re looking for.")}</div>
          ) : (
            <>
              <div className="mb-3 mt-4 flex h-3 gap-[3px] overflow-hidden rounded-md">{d.types.map((t) => <div key={t.name} style={{ width: `${t.percent}%`, background: t.color }} />)}</div>
              <div className="grid grid-cols-2 gap-x-[18px]">
                {d.types.map((t) => (
                  <div key={t.name} className="flex items-center gap-2 py-1 text-[13px]">
                    <span className="size-2 shrink-0 rounded-[4px]" style={{ background: t.color }} />
                    <span className="min-w-0 flex-1 truncate text-soft">{t.name}</span>
                    <span className="font-mono text-[12px]">{t.percent}%</span>
                  </div>
                ))}
              </div>
            </>
          )}
        </Card>
      </div>

      <div className="mt-4 grid grid-cols-3 gap-4">
        <Card className="px-[22px] py-5">
          <MonoLabel>{tl("When customers message")}</MonoLabel>
          <div className="mt-4 grid grid-cols-[repeat(24,minmax(0,1fr))] gap-[3px]" role="img" aria-label={`${tl("Messages by hour of the day.")} ${d.hourly.some(Boolean) ? tl("Busiest at {time}.", { time: `${String(d.hourly.indexOf(peak)).padStart(2, "0")}:00` }) : tl("No messages yet.")}`}>
            {d.hourly.map((n, h) => <span key={h} title={`${String(h).padStart(2, "0")}:00 · ${pluralOf(tl, n, "message")}`} className="h-[30px] rounded-[5px]" style={{ background: `rgba(92,200,255,${(0.07 + (n / peak) * 0.78).toFixed(2)})` }} />)}
          </div>
          <div className="mt-[6px] flex justify-between font-mono text-[11px] text-dim"><span>00</span><span>06</span><span>12</span><span>18</span><span>23</span></div>
          <div className="mt-4 flex gap-2 text-[13.5px] leading-[1.5] text-soft">
            <ZIcon name="moon" size={14} className="mt-[3px] shrink-0 text-mint-text" />
            <span>
              {!d.away ? (
                <>{tl("Set your office hours in")} <Link href={`${base}/settings#hours`} className="text-cyan-text no-underline">{tl("Settings")}</Link> {tl("to see what arrives while you’re closed.")}</>
              ) : d.away.total === 0 ? (
                tl("No enquiry arrived outside office hours in this period.")
              ) : (
                <><b>{d.away.share}%</b> {tl("of enquiries arrived outside office hours. Zeen replied to")} {d.away.answered === d.away.total ? tl("all") : `${d.away.answered} of ${d.away.total}`} {tl("of them")}{d.away.medianSeconds !== null && `, typically within ${wait(d.away.medianSeconds)}`}.</>
              )}
            </span>
          </div>
        </Card>
        <Card className="px-[22px] py-5">
          <MonoLabel>{tl("Team · after handoff")}</MonoLabel>
          <table className="mt-1 w-full border-collapse text-left">
            <thead>
              <tr className="font-mono text-[10.5px] uppercase tracking-[0.12em] text-dim">
                {["Person", "Booked", "Value", "Reply"].map((h) => <th key={h} className="py-2 font-normal">{h}</th>)}
              </tr>
            </thead>
            <tbody>
              {d.teamRows.map((m) => (
                <tr key={m.userId} className="border-t border-[rgba(255,255,255,0.06)] text-[14px]">
                  <td className="py-[11px]"><span className="flex items-center gap-2"><Avatar size={24} className="text-[9px]" style={{ background: m.color }}>{m.initial}</Avatar>{m.name}</span></td>
                  <td className="font-mono">{m.booked}</td>
                  <td className="font-mono text-mint-text">{m.value ? shortMoney(m.value, symbolFor(d.currency)) : formatMoney(0, d.currency)}</td>
                  <td className="font-mono text-mist">{minutes(m.replyMinutes)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="mt-2 text-[12px] text-dim">{tl("Reply is the typical wait for a first answer after a handoff.")}</div>
        </Card>
        <Card className="px-[22px] py-5">
          <div className="flex items-center justify-between gap-3">
            <MonoLabel>{tl("Top unanswered")}</MonoLabel>
            <Link href={`${base}/kb?tab=unanswered`} className="text-[13px] text-cyan-text no-underline">{tl("Fix in Knowledge base")}</Link>
          </div>
          {d.unanswered.length === 0 && <div className="mt-3 border-t border-[rgba(255,255,255,0.06)] py-3 text-[13.5px] text-dim">{tl("Nothing is waiting for an answer.")}</div>}
          <div className="mt-3">
            {d.unanswered.map((q) => (
              <div key={q.id} className="flex items-center gap-3 border-t border-[rgba(255,255,255,0.06)] py-[10px] text-[14px]">
                <span dir="auto" className="min-w-0 flex-1 truncate text-soft" title={q.question}>{q.question}</span>
                <span className="font-mono text-amber">{q.count}×</span>
              </div>
            ))}
          </div>
        </Card>
      </div>
    </div>
  );
}
