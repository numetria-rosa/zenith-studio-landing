"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { Avatar, Card, GlassButton, Input, MonoLabel, PageHeader, Pill, PrimaryButton, ZIcon } from "@/components/zeen";
import { isRtl } from "@/components/wa/tokens";
import { WithPrices } from "@/components/zeen/WithPrices";
import { BriefCard } from "@/components/zeen/BriefCard";
import type { TripBrief } from "@/lib/zeen/custom-trip";
import type { LeadFields } from "@/lib/whatsapp-umrah/agent/types";
import { MAX_SIM_MESSAGE } from "@/lib/zeen/simulator";
import { simulateAction, type SimReply } from "./actions";
import { useT } from "@/components/wa/i18n";

type Answer = Extract<SimReply, { ok: true }>;
export type SimEntry = { who: "customer"; text: string } | ({ who: "ai" } & Pick<Answer, "text" | "seconds" | "sources" | "teamReason" | "handedOver" | "addedToUnanswered" | "briefLines">);

const LINE = "mt-[6px] flex items-start justify-end gap-[6px] text-right font-mono text-[11px] leading-[1.5] text-dim";

/** What the reply was built from, and whether a person would be brought in. */
function Footnote({ e }: { e: Extract<SimEntry, { who: "ai" }> }) {
  const t = useT();
  return (
    <>
      <div className={LINE}>
        <ZIcon name="book" size={12} className="mt-[2px] shrink-0" />
        <span>
          {e.sources.length > 0 ? (
            `Answered from Knowledge base › ${e.sources.map((s) => s.title).join(" · ")}`
          ) : e.addedToUnanswered ? (
            <>{t("Answered from")} <span className="text-amber">{t("nothing yet · added to Unanswered")}</span></>
          ) : e.handedOver ? (
            t("Not answered from the knowledge base")
          ) : (
            t("No knowledge base item was used for this reply")
          )}
        </span>
      </div>
      {e.teamReason && (
        <div className={LINE}>
          <ZIcon name="userCheck" size={12} className="mt-[2px] shrink-0 text-amber" />
          <span><span className="text-amber">{t("Your team would be brought in:")}</span> {e.teamReason}</span>
        </div>
      )}
      {e.briefLines && <BriefCard className="mt-2" lines={e.briefLines} />}
    </>
  );
}

export function SimulatorChat({ agencyId, agencyName, questions, rail, initial = [] }: { agencyId: string; agencyName: string; questions: string[]; rail: ReactNode; initial?: SimEntry[] }) {
  const t = useT();
  const [entries, setEntries] = useState<SimEntry[]>(initial);
  const [known, setKnown] = useState<LeadFields>({});
  const [brief, setBrief] = useState<TripBrief | null>(null);
  const [text, setText] = useState("");
  const [error, setError] = useState("");
  // Not a transition: that stays pending while the page refreshes the sidebar counts, long after the reply has arrived.
  const [pending, setPending] = useState(false);
  const scroller = useRef<HTMLDivElement>(null);
  // Resetting while a reply is on its way must not bring that reply back.
  const session = useRef(0);
  useEffect(() => {
    scroller.current?.scrollTo({ top: scroller.current.scrollHeight });
  }, [entries.length, pending]);

  function send(override?: string) {
    const message = (override ?? text).trim();
    if (!message || pending) return;
    setText("");
    setError("");
    const history = entries.map((e) => ({ who: e.who, text: e.text }));
    const mine = session.current;
    setEntries((list) => [...list, { who: "customer", text: message }]);
    setPending(true);
    void (async () => {
      try {
        const r = await simulateAction(agencyId, message, history, known, brief);
        if (mine !== session.current) return;
        if (!r.ok) return setError(r.error);
        setKnown(r.known);
        setBrief(r.brief);
        setEntries((list) => [...list, { who: "ai", text: r.text, seconds: r.seconds, sources: r.sources, teamReason: r.teamReason, handedOver: r.handedOver, addedToUnanswered: r.addedToUnanswered, briefLines: r.briefLines }]);
      } catch {
        if (mine === session.current) setError("Something went wrong running this test. Please try again.");
      } finally {
        if (mine === session.current) setPending(false);
      }
    })();
  }

  const reset = () => { session.current++; setPending(false); setEntries([]); setKnown({}); setBrief(null); setText(""); setError(""); };

  return (
    <div>
      <PageHeader title={t("Simulator")} subtitle={t("Chat with Zeen like a customer would. Nothing here reaches WhatsApp or counts toward your replies.")} actions={<GlassButton onClick={reset}><ZIcon name="reset" size={16} />{t("Reset chat")}</GlassButton>} />
      <div className="grid grid-cols-[minmax(0,1fr)_320px] items-start gap-[18px]">
        <Card className="flex h-[760px] flex-col overflow-hidden">
          <div className="flex items-center gap-3 border-b border-[rgba(255,255,255,0.07)] px-5 py-[15px]">
            <Avatar size={38} className="bg-mint text-[15px]">Z</Avatar>
            <div className="min-w-0 flex-1">
              <div className="text-[15px] font-semibold">{t("Zeen")}</div>
              <div className="truncate text-[12.5px] text-dim">{agencyName} {t("· test mode")}</div>
            </div>
            <Pill color="#C7B0FF" dot>{t("Not sent to WhatsApp")}</Pill>
          </div>

          <div ref={scroller} aria-live="polite" className="flex min-h-0 flex-1 flex-col gap-[14px] overflow-y-auto p-[22px]">
            {entries.length === 0 && !pending && <div className="m-auto text-center text-[14px] text-dim">{t("Type a message below, or pick a test question.")}</div>}
            {entries.map((e, i) =>
              e.who === "customer" ? (
                <div key={i} className="flex">
                  <div dir={isRtl(e.text) ? "rtl" : "ltr"} className="max-w-[70%] whitespace-pre-wrap break-words rounded-[18px_18px_18px_6px] border border-[rgba(255,255,255,0.07)] bg-[#161821] px-4 py-3 text-[15px] leading-[1.5]">
                    {e.text}
                    <div dir="ltr" className="mt-[6px] font-mono text-[11px] text-dim">{t("You, as a customer")}</div>
                  </div>
                </div>
              ) : (
                <div key={i} className="flex justify-end">
                  <div className="max-w-[70%]">
                    <div dir={isRtl(e.text) ? "rtl" : "ltr"} className="whitespace-pre-wrap break-words rounded-[18px_18px_6px_18px] border border-[rgba(61,220,151,0.30)] bg-[rgba(61,220,151,0.10)] px-4 py-3 text-[15px] leading-[1.5]">
                      <WithPrices text={e.text} />
                      <div dir="ltr" className="mt-[6px] font-mono text-[11px] text-mint-text">{t("Zeen · AI ·")} {e.seconds.toFixed(1)}s</div>
                    </div>
                    <Footnote e={e} />
                  </div>
                </div>
              ),
            )}
            {pending && <div className="flex justify-end"><div className="rounded-[18px_18px_6px_18px] border border-[rgba(61,220,151,0.30)] bg-[rgba(61,220,151,0.10)] px-4 py-3 text-[15px] text-dim">{t("Zeen is typing…")}</div></div>}
            {error && <div role="alert" className="text-center text-[13.5px] text-ember-text">{t(error)}</div>}
          </div>

          {questions.length > 0 && (
            <div className="px-5">
              <MonoLabel className="mb-2 text-[10.5px]!">{t("Try a test question")}</MonoLabel>
              <div className="flex flex-wrap gap-2">
                {questions.map((q) => <GlassButton key={q} disabled={pending} onClick={() => send(q)} className="h-[34px]! max-w-full text-[13px]!"><span className="truncate">{q}</span></GlassButton>)}
              </div>
            </div>
          )}
          <form onSubmit={(e) => { e.preventDefault(); send(); }} className="flex items-center gap-[10px] px-5 pb-[18px] pt-[14px]">
            <Input aria-label={t("Test message")} autoComplete="off" maxLength={MAX_SIM_MESSAGE} placeholder={t("Ask about any trip…")} value={text} onChange={(e) => setText(e.target.value)} className="h-[50px]! rounded-full! px-5!" />
            <PrimaryButton type="submit" aria-label={t("Send")} disabled={pending} className="size-[50px]! shrink-0 p-0!"><ZIcon name="send" size={19} strokeWidth={2} /></PrimaryButton>
          </form>
        </Card>
        <div className="flex min-w-0 flex-col gap-4">{rail}</div>
      </div>
    </div>
  );
}
