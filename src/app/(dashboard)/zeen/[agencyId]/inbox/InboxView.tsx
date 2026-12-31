"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { Avatar, Card, GlassButton, IconButton, Input, MonoLabel, Pill, Popover, PopoverContent, PopoverItem, PopoverTrigger, PrimaryButton, Select, ZIcon, cx } from "@/components/zeen";
import { isRtl } from "@/components/wa/tokens";
import { HANDOFF_CATEGORIES, type HandoffCategory } from "@/lib/whatsapp-umrah/agent/handoff-category";
import { WithPrices } from "@/components/zeen/WithPrices";
import type { Currency } from "@/lib/zeen/kb/money";
import { INBOX_TABS, inInboxTab, startingTab, tabCounts, type InboxTab } from "@/lib/zeen/inbox";
import type { Teammate } from "@/lib/zeen/crm";
import type { Party } from "@/lib/zeen/quote";
import { fillTemplate, type TemplateOption } from "@/lib/zeen/templates";
import { addNoteAction, assignChatAction, backToZeenAction, loadTemplatesAction, sendTemplateAction, sendText, takeOverAction } from "./actions";
import { PaymentDialog, QuoteDialog, type QuoteOption } from "./Dialogs";
import { LeadPanel, type PanelLead } from "./LeadPanel";
import { useT } from "@/components/wa/i18n";

export type ChatItem = { id: string; name: string; color: string; preview: string; time: string; status: "AI" | "HUMAN" | "CLOSED"; waiting: boolean; assigneeId: string | null; hot: boolean; category: HandoffCategory | null; stageLabel: string | null; stageColor: string | null; search: string };

export type Entry =
  | { kind: "msg"; id: string; who: "customer" | "ai" | "team"; body: string; time: string; template: boolean }
  | { kind: "note"; id: string; author: string; body: string; time: string };

export type Thread = {
  id: string;
  contactId: string;
  name: string;
  firstName: string;
  color: string;
  status: "AI" | "HUMAN" | "CLOSED";
  assigneeId: string | null;
  hot: boolean;
  category: HandoffCategory | null;
  source: string;
  summary: [string, string | null][];
  entries: Entry[];
  window: { open: boolean; label: string };
  lead: PanelLead | null;
  brief?: { done: boolean; lines: [string, string][] } | null;
  pastTrips: string[];
  language: string;
  marketing: boolean;
  optedOut: boolean;
  quoteTitle: string | null;
  travelDates: string | null;
  party: Party;
  exportHref: string;
};

type Props = {
  agencyId: string;
  agencyName: string;
  meId: string;
  isOwner: boolean;
  chats: ChatItem[];
  thread: Thread | null;
  team: Teammate[];
  currency: Currency;
  quoteOptions: QuoteOption[];
  paymentUrl: string;
  openQuote: boolean;
};

const TAB_LABEL: Record<InboxTab, string> = { needs: "Needs you", mine: "Mine", zeen: "Zeen" };
const EMPTY: Record<InboxTab, string> = { needs: "Nobody is waiting for a person.", mine: "No chats are assigned to you.", zeen: "Zeen has no open chats." };

/** One pill after "Hot", as in the design: who has the chat, or Zeen, or where the quote stands. */
function ChatPill({ chat, who }: { chat: ChatItem; who: string | undefined }) {
  const tl = useT();
  const [label, color] =
    chat.status === "CLOSED" ? ["Closed", "#7D8392"]
    : who ? [who.split(" ")[0]!, "#9BDDFF"]
    : chat.status === "AI" ? ["Zeen", "#3DDC97"]
    : chat.stageLabel ? [chat.stageLabel, chat.stageColor!]
    : chat.waiting ? ["Needs you", "#FFD27A"]
    : ["With your team", "#7D8392"];
  return <Pill color={color} dot>{tl(label)}</Pill>;
}

export function InboxView(p: Props) {
  const tl = useT();
  const router = useRouter();
  const { thread } = p;
  const [tab, setTab] = useState<InboxTab>(() => startingTab(p.chats, p.meId, thread?.id ?? null));
  const [query, setQuery] = useState("");
  const [kind, setKind] = useState<HandoffCategory | null>(null);
  const [quoting, setQuoting] = useState(p.openQuote);
  const [paying, setPaying] = useState(false);
  const bodyRef = useRef<HTMLDivElement>(null);

  // New messages appear without reloading the page.
  useEffect(() => {
    const id = setInterval(() => router.refresh(), 15000);
    return () => clearInterval(id);
  }, [router]);
  useEffect(() => {
    bodyRef.current?.scrollTo({ top: bodyRef.current.scrollHeight });
  }, [thread?.id, thread?.entries.length]);

  const counts = tabCounts(p.chats, p.meId);
  const needle = query.trim().toLowerCase();
  // Searching looks through every chat, not just the open tab.
  const inTab = p.chats.filter((c) => inInboxTab(c, tab, p.meId));
  const kinds = (Object.keys(HANDOFF_CATEGORIES) as HandoffCategory[]).map((k) => [k, inTab.filter((c) => c.category === k).length] as const).filter(([, n]) => n > 0);
  const activeKind = kind && kinds.some(([k]) => k === kind) ? kind : null;
  const shown = needle ? p.chats.filter((c) => c.search.includes(needle)) : inTab.filter((c) => !activeKind || c.category === activeKind);
  const assignee = p.team.find((m) => m.userId === thread?.assigneeId);
  const refresh = () => router.refresh();

  return (
    <Card className="flex h-[760px] overflow-hidden">
      <div className="flex w-[310px] shrink-0 flex-col border-r border-[rgba(255,255,255,0.07)]">
        <div className="p-[14px]">
          <div className="relative">
            <span className="pointer-events-none absolute left-[13px] top-[13px] text-mist"><ZIcon name="search" size={16} /></span>
            <Input aria-label={tl("Search chats")} placeholder={tl("Search name, trip or message")} value={query} onChange={(e) => setQuery(e.target.value)} className="h-[42px]! pl-[38px]! text-[14px]!" />
          </div>
          <div role="tablist" aria-label={tl("Chats")} className="mt-[10px] flex gap-[3px] rounded-[11px] border border-[rgba(255,255,255,0.07)] bg-[rgba(255,255,255,0.03)] p-[3px]">
            {INBOX_TABS.map((t) => (
              <button key={t} type="button" role="tab" aria-selected={tab === t} onClick={() => setTab(t)} className={cx("h-[30px] flex-1 cursor-pointer whitespace-nowrap rounded-lg px-1 text-[12px] focus-visible:outline-2 focus-visible:outline-cyan", tab === t ? "bg-[rgba(255,255,255,0.08)] text-frost" : "text-mist")}>
                {tl(TAB_LABEL[t])} <span className={cx("font-mono", t === "needs" && counts.needs > 0 ? "text-amber" : "text-dim")}>{counts[t]}</span>
              </button>
            ))}
          </div>
          {kinds.length > 0 && (
            <div role="group" aria-label={tl("Filter by reason")} className="mt-[10px] flex flex-wrap gap-[5px]">
              {kinds.map(([k, n]) => (
                <button key={k} type="button" aria-pressed={activeKind === k} onClick={() => setKind(activeKind === k ? null : k)} className={cx("flex h-[26px] cursor-pointer items-center gap-[5px] rounded-full border px-[9px] text-[11.5px] focus-visible:outline-2 focus-visible:outline-cyan", activeKind === k ? "border-[rgba(92,200,255,0.5)] bg-[rgba(92,200,255,0.12)] text-frost" : "border-[rgba(255,255,255,0.1)] text-mist")}>
                  <span className="size-[6px] rounded-full" style={{ background: HANDOFF_CATEGORIES[k].color }} />{tl(HANDOFF_CATEGORIES[k].label)} <span className="font-mono text-dim">{n}</span>
                </button>
              ))}
            </div>
          )}
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto">
          {shown.length === 0 && <p className="m-0 px-5 py-6 text-center text-[13.5px] text-dim">{p.chats.length === 0 ? tl("No chats yet. They appear here as customers message your number.") : needle ? tl("No chat matches.") : tl(EMPTY[tab])}</p>}
          {shown.map((c) => {
            const on = c.id === thread?.id;
            const who = p.team.find((m) => m.userId === c.assigneeId);
            return (
              <Link key={c.id} href={`/zeen/${p.agencyId}/inbox?c=${c.id}`} aria-current={on ? "true" : undefined} className={cx("mx-2 mb-1 flex gap-3 rounded-[14px] px-[14px] py-[13px] text-frost no-underline focus-visible:outline-2 focus-visible:outline-cyan", on ? "bg-[rgba(92,200,255,0.07)] shadow-[inset_0_0_0_1px_rgba(92,200,255,0.30)]" : "hover:bg-[rgba(255,255,255,0.03)]")}>
                <Avatar size={38} className="text-[15px]" style={{ background: c.color }}>{c.name.charAt(0).toUpperCase()}</Avatar>
                <span className="min-w-0 flex-1">
                  <span className="flex justify-between gap-2">
                    <span className="truncate text-[14.5px] font-semibold">{c.name}</span>
                    <span className="shrink-0 font-mono text-[11px] text-dim">{c.time}</span>
                  </span>
                  <span dir={isRtl(c.preview) ? "rtl" : "ltr"} className="mt-[2px] block truncate text-left text-[13px] text-mist">{c.preview}</span>
                  <span className="mt-[7px] flex flex-wrap gap-[5px]">
                    {c.hot && <Pill color="#FF9BB0" dot>{tl("Hot")}</Pill>}
                    <ChatPill chat={c} who={who?.name} />
                    {c.category && <Pill color={HANDOFF_CATEGORIES[c.category].color}>{tl(HANDOFF_CATEGORIES[c.category].label)}</Pill>}
                  </span>
                </span>
              </Link>
            );
          })}
        </div>
      </div>

      {thread ? (
        <>
          <div className="flex min-w-0 flex-1 flex-col">
            <div className="flex flex-wrap items-center gap-2 border-b border-[rgba(255,255,255,0.07)] py-[14px] pl-5 pr-3">
              <Avatar size={40} className="text-[16px]" style={{ background: thread.color }}>{thread.name.charAt(0).toUpperCase()}</Avatar>
              <div className="min-w-[166px] flex-1">
                <div className="flex items-center gap-2">
                  <span className="truncate text-[16px] font-semibold">{thread.name}</span>
                  {thread.hot && <Pill color="#FF9BB0" dot>{tl("Hot")}</Pill>}
                </div>
                <div className="mt-[3px] flex flex-wrap items-center gap-x-2 gap-y-1">
                  {thread.category && <Pill color={HANDOFF_CATEGORIES[thread.category].color}>{tl(HANDOFF_CATEGORIES[thread.category].label)}</Pill>}
                  <span className="truncate font-mono text-[11.5px] text-dim">{thread.source}</span>
                </div>
              </div>
              <ChatControls key={thread.id} agencyId={p.agencyId} thread={thread} team={p.team} assignee={assignee} onChanged={refresh} />
            </div>

            <div className="mx-5 mt-[14px] rounded-2xl border border-[rgba(127,240,189,0.25)] bg-[linear-gradient(135deg,rgba(61,220,151,0.07),rgba(92,200,255,0.05))] px-4 py-[14px]">
              <div className="flex items-center gap-2">
                <ZIcon name="sparkle" size={14} className="text-mint-text" />
                <MonoLabel className="text-[10.5px]! text-mint-text!">{tl("Zeen’s trip summary")}</MonoLabel>
                <span className="flex-1" />
                <span className="font-mono text-[11px] text-dim">{tl("auto-updated")}</span>
              </div>
              <div className="mt-3 grid grid-cols-4 gap-[10px]">
                {thread.summary.map(([label, value]) => (
                  <div key={label} className="min-w-0">
                    <div className="text-[11.5px] text-dim">{label}</div>
                    <div className={cx("mt-[2px] truncate text-[14px]", !value && "text-dim")} title={value ?? undefined}>{value ?? "–"}</div>
                  </div>
                ))}
              </div>
            </div>

            <div ref={bodyRef} className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-5 py-4">
              {thread.entries.map((e) =>
                e.kind === "note" ? (
                  <div key={e.id} className="flex max-w-[80%] gap-[10px] self-center rounded-xl border border-dashed border-[rgba(255,210,122,0.45)] bg-[rgba(255,210,122,0.08)] px-[14px] py-[10px] text-[13.5px] text-[#E9DDBF]">
                    <ZIcon name="note" size={15} className="mt-[2px] shrink-0 text-amber" />
                    <span className="whitespace-pre-wrap"><b>{e.author}</b> {tl("(internal note,")} {e.time}): {e.body}</span>
                  </div>
                ) : (
                  <div key={e.id} className={cx("flex", e.who !== "customer" && "justify-end")}>
                    <div
                      dir={isRtl(e.body) ? "rtl" : "ltr"}
                      className={cx(
                        "max-w-[68%] whitespace-pre-wrap break-words border px-[15px] py-[11px] text-[14.5px] leading-[1.5]",
                        e.who === "customer" && "rounded-[18px_18px_18px_6px] border-[rgba(255,255,255,0.07)] bg-[#161821]",
                        e.who === "ai" && "rounded-[18px_18px_6px_18px] border-[rgba(61,220,151,0.30)] bg-[rgba(61,220,151,0.10)]",
                        e.who === "team" && "rounded-[18px_18px_6px_18px] border-[rgba(92,200,255,0.30)] bg-[rgba(92,200,255,0.10)]",
                      )}
                    >
                      {e.who === "ai" ? <WithPrices text={e.body} /> : e.body}
                      <div dir="ltr" className={cx("mt-[5px] font-mono text-[10.5px]", e.who === "customer" ? "text-dim" : e.who === "ai" ? "text-mint-text" : "text-cyan-text")}>
                        {e.who === "customer" ? thread.firstName : e.who === "ai" ? tl("Zeen · AI") : tl("Your team")}{e.template ? tl(" · template") : ""} · {e.time}
                      </div>
                    </div>
                  </div>
                ),
              )}
            </div>

            <Composer key={thread.id} agencyId={p.agencyId} thread={thread} onSent={refresh} onQuote={() => setQuoting(true)} onPayment={() => setPaying(true)} />
          </div>

          <LeadPanel
            key={`panel-${thread.id}`}
            agencyId={p.agencyId}
            contactId={thread.contactId}
            lead={thread.lead}
            brief={thread.brief}
            team={p.team}
            currency={p.currency}
            pastTrips={thread.pastTrips}
            language={thread.language}
            marketing={thread.marketing}
            optedOut={thread.optedOut}
            exportHref={thread.exportHref}
            isOwner={p.isOwner}
            onQuote={() => setQuoting(true)}
            onPayment={() => setPaying(true)}
            onChanged={refresh}
            onDeleted={() => { router.replace(`/zeen/${p.agencyId}/inbox`); router.refresh(); }}
          />

          {quoting && <QuoteDialog agencyId={p.agencyId} conversationId={thread.id} firstName={thread.firstName} agencyName={p.agencyName} currency={p.currency} windowOpen={thread.window.open} open={quoting} onOpenChange={setQuoting} onSent={refresh} options={p.quoteOptions} startWith={thread.quoteTitle} party={thread.party} travelDates={thread.travelDates} />}
          {paying && <PaymentDialog agencyId={p.agencyId} conversationId={thread.id} firstName={thread.firstName} agencyName={p.agencyName} currency={p.currency} windowOpen={thread.window.open} open={paying} onOpenChange={setPaying} onSent={refresh} defaultUrl={p.paymentUrl} suggestedAmount={null} canSaveDefault={p.isOwner} />}
        </>
      ) : (
        <div className="flex min-w-0 flex-1 items-center justify-center px-8 text-center text-[14px] text-dim">{p.chats.length === 0 ? tl("Chats appear here as customers message your number.") : tl("Pick a chat on the left.")}</div>
      )}
    </Card>
  );
}

/** Assign to a teammate, and hand the chat back to Zeen or take it over. */
function ChatControls({ agencyId, thread, team, assignee, onChanged }: { agencyId: string; thread: Thread; team: Teammate[]; assignee: Teammate | undefined; onChanged: () => void }) {
  const tl = useT();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const run = (fn: () => Promise<{ ok: true } | { ok: false; error: string }>) =>
    start(async () => {
      setError("");
      const r = await fn();
      if (!r.ok) setError(r.error);
      else onChanged();
    });
  return (
    <>
      {error && <span role="alert" className="text-[12px] text-ember-text">{tl(error)}</span>}
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <GlassButton className="h-9! px-3! text-[13px]!" disabled={pending}>
            {assignee && <Avatar size={20} className="text-[8px]" style={{ background: assignee.color }}>{assignee.initial}</Avatar>}
            {assignee ? assignee.name.split(" ")[0] : tl("Assign")}
            <ZIcon name="chevronDown" size={14} />
          </GlassButton>
        </PopoverTrigger>
        <PopoverContent className="w-[220px]">
          {team.map((m) => (
            <PopoverItem key={m.userId} onClick={() => { setOpen(false); run(() => assignChatAction(agencyId, thread.id, m.userId)); }}>
              <span className="flex items-center gap-2"><Avatar size={20} className="text-[8px]" style={{ background: m.color }}>{m.initial}</Avatar>{m.name}</span>
              {m.userId === assignee?.userId && <ZIcon name="check" size={14} className="text-mint-text" />}
            </PopoverItem>
          ))}
          {assignee && <PopoverItem onClick={() => { setOpen(false); run(() => assignChatAction(agencyId, thread.id, null)); }}>{tl("Nobody in particular")}</PopoverItem>}
        </PopoverContent>
      </Popover>
      {thread.status === "HUMAN" ? (
        <GlassButton className="h-9! px-3! text-[13px]!" disabled={pending} onClick={() => run(() => backToZeenAction(agencyId, thread.id))}><ZIcon name="sparkle" size={15} className="text-mint-text" />{tl("Back to Zeen")}</GlassButton>
      ) : thread.status === "AI" ? (
        <GlassButton className="h-9! px-3! text-[13px]!" disabled={pending} onClick={() => run(() => takeOverAction(agencyId, thread.id))}><ZIcon name="userCheck" size={15} />{tl("Take over")}</GlassButton>
      ) : null}
    </>
  );
}

/** Reply or internal note. Inside the 24-hour window a reply is free text; outside it only an approved template can go. */
function Composer({ agencyId, thread, onSent, onQuote, onPayment }: { agencyId: string; thread: Thread; onSent: () => void; onQuote: () => void; onPayment: () => void }) {
  const tl = useT();
  const [mode, setMode] = useState<"reply" | "note">("reply");
  const [text, setText] = useState("");
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const templatesNeeded = mode === "reply" && !thread.window.open && !thread.optedOut;

  const submit = () =>
    start(async () => {
      setError("");
      const r = mode === "note" ? await addNoteAction(agencyId, thread.id, text) : await sendText(agencyId, thread.id, text);
      if (!r.ok) return setError(r.error);
      setText("");
      onSent();
    });

  return (
    <div className="border-t border-[rgba(255,255,255,0.07)] px-5 pb-4 pt-3">
      <div className="mb-[10px] flex items-center gap-2">
        {(["reply", "note"] as const).map((m) => (
          <button key={m} type="button" aria-pressed={mode === m} onClick={() => { setMode(m); setError(""); }} className={cx("h-[30px] cursor-pointer rounded-lg px-3 text-[13px] focus-visible:outline-2 focus-visible:outline-cyan", mode === m ? "bg-[rgba(255,255,255,0.08)] text-frost" : "text-mist")}>
            {m === "reply" ? tl("Reply") : tl("Internal note")}
          </button>
        ))}
        <span className="flex-1" />
        <span className={cx("inline-flex items-center gap-[6px] font-mono text-[12px] uppercase", thread.window.open ? "text-mint-text" : "text-amber")}><ZIcon name="clock" size={13} />{thread.window.label}</span>
      </div>
      {mode === "reply" && thread.optedOut ? (
        <div className="py-3 text-[13.5px] text-ember-text">{tl("This customer sent STOP. Nothing can be sent unless they message START.")}</div>
      ) : templatesNeeded ? (
        <TemplateComposer agencyId={agencyId} thread={thread} onSent={onSent} />
      ) : (
        <form onSubmit={(e) => { e.preventDefault(); submit(); }} className="flex items-center gap-2">
          <Input aria-label={mode === "note" ? tl("Internal note") : tl("Your reply")} autoComplete="off" value={text} onChange={(e) => setText(e.target.value)} placeholder={mode === "note" ? tl("Note for your team. The customer never sees it.") : `Reply to ${thread.firstName}…`} className={cx("rounded-full! px-[18px]!", mode === "note" && "border-dashed! border-[rgba(255,210,122,0.45)]!")} />
          {mode === "reply" && (
            <>
              <IconButton size="lg" aria-label={tl("Send quote")} title={tl("Send quote")} onClick={onQuote}><ZIcon name="quote" size={18} /></IconButton>
              <IconButton size="lg" aria-label={tl("Payment link")} title={tl("Payment link")} onClick={onPayment}><ZIcon name="link" size={18} /></IconButton>
            </>
          )}
          <PrimaryButton type="submit" disabled={pending || !text.trim()} className="h-[46px]!">
            {pending ? tl("Saving...") : mode === "note" ? tl("Add note") : tl("Send")}
            <ZIcon name="send" size={16} strokeWidth={2} />
          </PrimaryButton>
        </form>
      )}
      {mode === "reply" && thread.window.open && thread.status === "AI" && <div className="mt-2 text-[12px] text-dim">{tl("Zeen is answering this chat. If you send a reply, Zeen steps back until you hand the chat back.")}</div>}
      {error && <div role="alert" className="mt-2 text-[13px] text-ember-text">{tl(error)}</div>}
    </div>
  );
}

function TemplateComposer({ agencyId, thread, onSent }: { agencyId: string; thread: Thread; onSent: () => void }) {
  const tl = useT();
  const [list, setList] = useState<TemplateOption[] | null>(null);
  const [loadError, setLoadError] = useState("");
  const [pick, setPick] = useState("");
  const [values, setValues] = useState<string[]>([]);
  const [error, setError] = useState("");
  const [pending, start] = useTransition();

  useEffect(() => {
    let alive = true;
    void loadTemplatesAction(agencyId).then((r) => {
      if (!alive) return;
      if (r.ok) setList(r.templates);
      else setLoadError(r.error);
    });
    return () => { alive = false; };
  }, [agencyId]);

  const key = (t: TemplateOption) => `${t.name}|${t.language}`;
  const chosen = list?.find((t) => key(t) === pick) ?? null;

  if (loadError) return <div className="py-2 text-[13.5px] text-mist">{loadError} {tl("Only approved templates can be sent now.")}</div>;
  if (!list) return <div className="py-3 text-[13.5px] text-dim">{tl("Loading your approved templates…")}</div>;
  if (list.length === 0) return <div className="py-2 text-[13.5px] leading-[1.5] text-mist">{tl("You have no approved templates this app can send. Create one in WhatsApp Manager; once Meta approves it, it appears here.")}</div>;

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center gap-2">
        <div className="min-w-0 flex-1">
          <Select aria-label={tl("Approved template")} placeholder={tl("Choose an approved template")} value={pick || null} onChange={(v) => { setPick(v); const t = list.find((x) => key(x) === v); setValues(Array.from({ length: t?.params ?? 0 }, (_, i) => (i === 0 ? thread.firstName : ""))); setError(""); }} options={list.map((t) => ({ value: key(t), label: `${t.name} · ${t.language} · ${t.category.toLowerCase()}` }))} />
        </div>
        <PrimaryButton
          className="h-[46px]!"
          disabled={pending || !chosen || values.some((v) => !v.trim())}
          onClick={() => start(async () => { const r = await sendTemplateAction(agencyId, thread.id, chosen!.name, chosen!.language, values); if (!r.ok) setError(r.error); else onSent(); })}
        >
          {pending ? tl("Sending...") : tl("Send template")}
        </PrimaryButton>
      </div>
      {chosen && values.map((v, i) => <Input key={i} aria-label={`Blank ${i + 1}`} placeholder={`Blank {{${i + 1}}}`} value={v} onChange={(e) => setValues(values.map((x, j) => (j === i ? e.target.value : x)))} className="h-10! text-[14px]!" />)}
      {chosen && <div className="max-h-[70px] overflow-y-auto whitespace-pre-wrap text-[12.5px] text-mist">{fillTemplate(chosen.body, values.map((v, i) => v || `{{${i + 1}}}`))}</div>}
      {error && <div role="alert" className="text-[13px] text-ember-text">{tl(error)}</div>}
    </div>
  );
}
