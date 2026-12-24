import Link from "next/link";
import { plural as pluralOf } from "@/lib/whatsapp-umrah/plural";
import type { ComponentProps } from "react";
import { Card, GlassButton, MonoLabel, PageHeader, Pill, PrimaryButton, ZIcon, cx } from "@/components/zeen";
import { Modal } from "@/components/wa/ConfirmDialog";
import type { marketForWhopPlanId } from "@/lib/whatsapp-umrah/whop-plans";
import { formatMoney, symbolFor } from "@/lib/zeen/kb/money";
import { shortMoney } from "@/lib/zeen/leads";
import { QUEUE_META } from "@/lib/zeen/overview";
import type { loadOverview } from "@/lib/zeen/overview-data";
import { AgentSwitch } from "../../whatsapp-umrah/[agencyId]/AgentSwitch";
import { ConnectPanel } from "../../whatsapp-umrah/[agencyId]/ConnectPanel";
import { getT } from "@/lib/whatsapp-umrah/ui-lang-server";

const QUEUE_SHOWN = 5;
const hh = (h: number) => `${String(h).padStart(2, "0")}:00`;

type Props = {
  agencyId: string;
  agency: ComponentProps<typeof ConnectPanel>["agency"] & { status: string; agentPausedAt: Date | null; whatsapp: { status: string; displayPhoneNumber: string | null; lastError: string | null } | null };
  email: string;
  market: ReturnType<typeof marketForWhopPlanId>;
  overview: Awaited<ReturnType<typeof loadOverview>>;
  showAll: boolean;
};

export async function OverviewView({ agencyId, agency, email, market, overview: o, showAll }: Props) {
  const tl = await getT();
  const base = `/zeen/${agencyId}`;
  const money = (n: number) => formatMoney(n, o.currency);
  const connected = agency.whatsapp?.status === "CONNECTED";
  const live = agency.status === "LIVE" && connected;

  const s = o.setup;
  const c = s.counts;
  const plural = (n: number, word: string) => pluralOf(tl, n, word);
  const setup: { done: boolean; title: string; detail: string; warn?: boolean; manage?: boolean; action?: { label: string; href: string } }[] = [
    { done: s.liveDocs > 0, title: tl("Trips, packages and FAQs added"), detail: `${plural(c.TRIP, "trip")} · ${plural(c.GROUP_PACKAGE, "package")} · ${plural(c.FAQ, "FAQ")} · ${c.INFO} ${tl("info")}`, action: s.liveDocs > 0 ? undefined : { label: tl("Add"), href: `${base}/kb` } },
    { done: connected, title: connected ? tl("WhatsApp connected") : tl("WhatsApp not connected"), detail: connected ? (agency.whatsapp?.displayPhoneNumber ?? "") : tl("Connect your number below"), warn: !connected, manage: connected },
    { done: s.hasSettings, title: tl("Tone, languages and hours set"), detail: s.hasSettings ? `${s.tone === "FORMAL" ? tl("Formal") : tl("Warm")} · ${plural(s.languages, "language")} · ${s.open247 ? tl("open 24/7") : tl("set hours")}` : tl("Choose how Zeen talks"), action: s.hasSettings ? undefined : { label: tl("Set up"), href: `${base}/settings` } },
    { done: s.tested, title: tl("Tested in the simulator"), detail: s.tested ? tl("Run a test any time") : tl("Ask Zeen a question before customers do"), action: s.tested ? undefined : { label: tl("Test"), href: `${base}/simulator` } },
  ];
  const done = setup.filter((r) => r.done).length;
  const setupFinished = done === setup.length;

  const subtitle = agency.agentPausedAt && live ? (
    tl("Zeen is paused. Your team is answering customers.")
  ) : !connected ? (
    tl("Connect your WhatsApp number to go live.")
  ) : agency.status !== "LIVE" ? (
    tl("A few steps left before you're live.")
  ) : (
    <>
      {tl("Zeen handled")} <b className="text-frost">{plural(o.away.chats, "chat")}</b> {tl("overnight.")} <b className="text-amber">{plural(o.queue.length, "thing")}</b> {o.queue.length === 1 ? tl("needs") : tl("need")} {tl("you today.")}
    </>
  );

  const setupCard = (
    <Card className="px-[22px] pb-2 pt-5">
      <div className="mb-2 flex items-center justify-between">
        <MonoLabel>{tl("Setup")}</MonoLabel>
        <Pill color={setupFinished ? "#3DDC97" : "#FFD27A"}>{done} {tl("of")} {setup.length} {tl("done")}</Pill>
      </div>
      {setup.map((r) => (
        <div key={r.title} className="flex gap-3 border-t border-[rgba(255,255,255,0.06)] py-3">
          <span className={cx("inline-flex size-6 shrink-0 items-center justify-center rounded-[12px]", r.done ? "bg-mint text-void" : "border-[1.5px] border-[rgba(255,255,255,0.25)]")}>{r.done && <ZIcon name="check" size={13} strokeWidth={2.6} />}</span>
          <div className="min-w-0 flex-1">
            <div className="text-[14.5px]">{r.title}</div>
            <div className={cx("mt-[2px] text-[13px]", r.warn ? "text-amber" : "text-dim")}>{r.detail}</div>
          </div>
          {r.manage && (
            <Modal title={tl("Manage your WhatsApp number")} description={tl("Reconnect your number, or connect a different one.")} trigger={<button type="button" className="cursor-pointer self-center text-[13px] text-cyan-text">{tl("Manage")}</button>}>
              <ConnectPanel agency={agency} email={email} />
            </Modal>
          )}
          {r.action && <Link href={r.action.href} className="self-center text-[13px] text-cyan-text no-underline">{r.action.label}</Link>}
        </div>
      ))}
    </Card>
  );

  const tiles = [
    { label: tl("Enquiries today"), value: String(o.kpis.enquiriesToday), caption: `${o.kpis.enquiriesDelta >= 0 ? "+" : ""}${o.kpis.enquiriesDelta} ${tl("vs yesterday")}`, color: "#5CC8FF", icon: "chat" as const },
    { label: tl("Quotes sent"), value: String(o.kpis.quotesToday), caption: `${tl("This week")}: ${o.kpis.quotesWeek}`, color: "#FFD27A", icon: "quote" as const },
    { label: tl("Bookings"), value: String(o.kpis.bookingsWeek), caption: tl("This week"), color: "#3DDC97", icon: "check" as const },
    { label: tl("Open pipeline"), value: shortMoney(o.kpis.pipelineValue, symbolFor(o.currency)), caption: plural(o.kpis.pipelineCount, "lead"), color: "#C7B0FF", icon: "pound" as const },
  ];

  const queue = showAll ? o.queue : o.queue.slice(0, QUEUE_SHOWN);
  const r = o.report;
  const report: [string, string, string][] = [
    [tl("Enquiries"), String(r.enquiries), r.outsideHours === null ? tl("Set your office hours in Settings to see how many came in after hours") : `${r.outsideHours} came in outside your office hours`],
    [tl("New leads"), String(r.newLeads), r.newLeadsValue > 0 ? `${money(r.newLeadsValue)} quoted or entered so far` : tl("No value recorded on them yet")],
    [tl("Quoted"), plural(r.quotes, "lead"), tl("Quotes sent from the inbox")],
    [tl("Booked"), r.bookedValue > 0 ? money(r.bookedValue) : String(r.bookings), tl("{what} moved to Booked", { what: plural(r.bookings, "booking") })],
  ];

  return (
    <div>
      <PageHeader
        title={tl("Overview")}
        subtitle={subtitle}
        actions={
          <>
            {market && <Pill color="#9BDDFF" title={`Signed up in ${market.currency}. Extra replies are bought in the same currency.`}>{market.market} · {market.currency}</Pill>}
            <GlassButton href={`${base}/simulator`}>
              <ZIcon name="chat" size={16} className="text-soft" />
              {tl("Test Zeen")}
            </GlassButton>
            <PrimaryButton href={`${base}/inbox`}>
              <ZIcon name="inbox" size={16} strokeWidth={2} />
              {tl("Open inbox")}
            </PrimaryButton>
          </>
        }
      />

      {live && <AgentSwitch agencyId={agencyId} agentName="Zeen" paused={!!agency.agentPausedAt} since={agency.agentPausedAt ? agency.agentPausedAt.toISOString().slice(0, 10) : null} />}

      {!connected && (
        <Card className="mb-[18px] p-6">
          <h2 className="m-0 text-[18px] font-semibold">{tl("Connect your WhatsApp number")}</h2>
          <p className="mb-4 mt-1 text-[14px] text-mist">{tl("Zeen starts answering customers as soon as your number is connected.")}</p>
          <ConnectPanel agency={agency} email={email} />
        </Card>
      )}

      {agency.whatsapp?.lastError && (
        <div role="alert" className="mb-[18px] flex items-start gap-4 rounded-[22px] border border-[rgba(255,92,122,0.4)] bg-[rgba(255,92,122,0.07)] px-[22px] py-5">
          <ZIcon name="info" size={22} className="text-ember-text" />
          <div>
            <div className="text-[16px] font-semibold">{tl("WhatsApp replies are not going out")}</div>
            <div className="mt-1 text-[14px] text-soft">{agency.whatsapp.lastError}</div>
          </div>
        </div>
      )}

      <div className="grid grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)] items-start gap-[18px]">
        <div className="flex flex-col gap-[18px]">
          <Card className="overflow-hidden">
            <div className="flex items-center justify-between px-[22px] pb-[14px] pt-[18px]">
              <div className="flex items-center gap-[10px]">
                <MonoLabel>{tl("Needs you")}</MonoLabel>
                <Pill color="#FFD27A">{o.queue.length}</Pill>
              </div>
              {o.queue.length > QUEUE_SHOWN && <Link href={showAll ? base : `${base}?all=1`} className="text-[13.5px] text-cyan-text no-underline">{showAll ? tl("Show fewer") : tl("See all")}</Link>}
            </div>
            {queue.length === 0 && <div className="border-t border-[rgba(255,255,255,0.06)] px-[22px] py-8 text-center text-[14px] text-mist">{tl("Nothing needs you right now. Hot leads, people asking for you, expiring quotes and questions Zeen can’t answer show up here.")}</div>}
            {queue.map((item, i) => {
              const m = QUEUE_META[item.kind];
              const Button = i === 0 && item.kind === "hot" ? PrimaryButton : GlassButton;
              return (
                <div key={item.key} className="flex items-center gap-4 border-t border-[rgba(255,255,255,0.06)] px-[22px] py-4">
                  <span className="inline-flex size-[42px] shrink-0 items-center justify-center rounded-xl border" style={{ background: `${m.color}1A`, borderColor: `${m.color}45`, color: m.color }}><ZIcon name={m.icon} size={19} /></span>
                  <div className="min-w-0 flex-1">
                    <div className="font-mono text-[11px] uppercase tracking-[0.1em]" style={{ color: m.color }}>{tl(m.label)}</div>
                    <div className="mt-[3px] truncate text-[15.5px]">{item.title}</div>
                    <div className="mt-[2px] text-[13px] text-dim">{item.detail}</div>
                  </div>
                  <Button href={item.href} className="h-[38px]! text-[13.5px]!">{tl(item.action)}</Button>
                </div>
              );
            })}
          </Card>

          <Card className="px-[22px] py-5">
            <div className="flex items-center justify-between">
              <MonoLabel>{tl("What Zeen brought in · last 30 days")}</MonoLabel>
              <Link href={`${base}/leads`} className="text-[13px] text-cyan-text no-underline">{tl("Leads")}</Link>
            </div>
            <div className="mt-4 grid grid-cols-4 gap-3">
              {report.map(([label, value, note]) => (
                <div key={label}>
                  <div className="text-[13px] text-mist">{label}</div>
                  <div className="mt-1 text-[24px] font-semibold tracking-[-0.02em]">{value}</div>
                  <div className="mt-1 text-[12.5px] leading-[1.45] text-dim">{note}</div>
                </div>
              ))}
            </div>
            <div className="mt-3 border-t border-[rgba(255,255,255,0.06)] pt-3 text-[12px] text-dim">{tl("Counted from what is recorded here. It doesn’t mean every sale was down to Zeen.")}</div>
          </Card>

          <Card className="px-[22px] py-5">
            <div className="mb-2 flex items-center justify-between">
              <MonoLabel>{tl("Top destinations · this week")}</MonoLabel>
              <Link href={`${base}/analytics`} className="text-[13px] text-cyan-text no-underline">{tl("Analytics")}</Link>
            </div>
            {o.destinations.length === 0 && <div className="py-3 text-[13.5px] text-dim">{tl("Destinations appear here as customers ask about them.")}</div>}
            {o.destinations.map((d) => (
              <div key={d.name} className="grid grid-cols-[120px_minmax(0,1fr)_30px] items-center gap-[10px] py-[6px] text-[13.5px]">
                <span className="truncate text-soft">{d.name}</span>
                <div className="h-2 rounded-[4px] bg-[rgba(255,255,255,0.05)]"><div className="h-full rounded-[4px] bg-[linear-gradient(90deg,#5CC8FF,#3DDC97)]" style={{ width: `${d.pct}%` }} /></div>
                <span className="text-right font-mono text-[12px]">{d.count}</span>
              </div>
            ))}
          </Card>
        </div>

        <div className="flex flex-col gap-[18px]">
          {!setupFinished && setupCard}
          <div className="grid grid-cols-2 gap-3">
            {tiles.map((t) => (
              <Card key={t.label} className="rounded-[20px]! p-[18px]">
                <div className="flex items-center justify-between">
                  <span className="text-[13px] text-mist">{t.label}</span>
                  <ZIcon name={t.icon} size={16} style={{ color: t.color }} />
                </div>
                <div className="mt-2 text-[30px] font-semibold tracking-[-0.03em]">{t.value}</div>
                <div className="mt-1 font-mono text-[11px] uppercase text-dim">{t.caption}</div>
              </Card>
            ))}
          </div>
          <div className="rounded-[22px] border border-[rgba(155,221,255,0.22)] bg-[linear-gradient(135deg,rgba(92,200,255,0.08),rgba(139,92,246,0.08))] p-5">
            <div className="flex items-center gap-[10px]">
              <ZIcon name="moon" size={18} className="text-cyan-text" />
              <MonoLabel className="text-cyan-text!">{tl("While you were away · 18:00–09:00")}</MonoLabel>
            </div>
            <div className="mt-4 grid grid-cols-3 gap-[10px]">
              {([[o.away.chats, tl("chats")], [o.away.answered, tl("fully answered")], [o.away.handed, tl("handed to you")]] as const).map(([n, label]) => (
                <div key={label}>
                  <div className="text-[26px] font-semibold">{n}</div>
                  <div className="mt-[2px] text-[12.5px] text-mist">{label}</div>
                </div>
              ))}
            </div>
            <div className="mt-[14px] text-[13.5px] leading-[1.5] text-soft">
              {o.away.chats === 0 ? tl("No messages arrived in that time.") : <>{o.away.busiest !== null && `Busiest at ${hh(o.away.busiest)}. `}{o.away.places.length > 0 && <>{tl("Most asked about")} {o.away.places.map((p, i) => <span key={p}>{i > 0 && (i === o.away.places.length - 1 ? tl(" and ") : ", ")}<b>{p}</b></span>)}.</>}</>}
            </div>
          </div>
          {setupFinished && setupCard}
        </div>
      </div>
    </div>
  );
}
