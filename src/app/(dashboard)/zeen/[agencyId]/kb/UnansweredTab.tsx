"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Card, GhostButton, GlassButton, MonoLabel, PrimaryButton, Textarea, ZIcon } from "@/components/zeen";
import { answerUnansweredAction, dismissUnansweredAction } from "./actions";
import { useT } from "@/components/wa/i18n";

export type UnansweredRow = { id: string; question: string; count: number; ago: string; by: string | null };

/** Questions Zeen could not answer, most asked first. Write the answer once and it becomes a live FAQ (or an info card) and leaves the list. */
export function UnansweredTab({ rows, answeredThisMonth, agencyId }: { rows: UnansweredRow[]; answeredThisMonth: number; agencyId: string }) {
  const t = useT();
  return (
    <Card className="overflow-hidden">
      <div className="flex items-center gap-[10px] px-5 py-[18px]">
        <MonoLabel>{t("Questions Zeen couldn’t answer")}</MonoLabel>
        <span className="flex-1" />
        <span className="text-[13px] text-dim">{t("Most asked first ·")} {answeredThisMonth} {t("answered this month")}</span>
      </div>
      {rows.length === 0 && <p className="m-0 border-t border-[rgba(255,255,255,0.06)] px-5 py-10 text-center text-[14px] text-mist">{t("Nothing waiting. When a customer asks something Zeen can’t answer from your knowledge base, it lands here, most asked first.")}</p>}
      {rows.map((r, i) => (
        <Row key={r.id} agencyId={agencyId} row={r} startOpen={i === 0} />
      ))}
    </Card>
  );
}

function Row({ agencyId, row, startOpen }: { agencyId: string; row: UnansweredRow; startOpen: boolean }) {
  const t = useT();
  const router = useRouter();
  const [open, setOpen] = useState(startOpen);
  const [answer, setAnswer] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function go(as: "faq" | "info") {
    if (!answer.trim()) {
      setOpen(true);
      return setError("Write the answer first.");
    }
    setBusy(true);
    setError("");
    const r = await answerUnansweredAction(agencyId, row.id, answer, as);
    setBusy(false);
    if (!r.ok) return setError(r.error);
    if (r.warning) return setError(r.warning);
    router.refresh();
  }

  return (
    <div className="flex items-start gap-[14px] border-t border-[rgba(255,255,255,0.06)] px-5 py-4">
      <span className="inline-flex size-9 shrink-0 items-center justify-center rounded-xl border border-[rgba(255,210,122,0.4)] bg-[rgba(255,210,122,0.12)] text-amber"><ZIcon name="help" size={17} /></span>
      <div className="min-w-0 flex-1">
        <div className="text-[15px]">{row.question}</div>
        <div className="mt-[3px] text-[12.5px] text-dim">{t("Asked")} <b className="text-amber">{row.count}×</b> {t("· last")} {row.ago}{row.by ? ` by ${row.by}` : ""}</div>
        {open && <Textarea aria-label={`Answer to: ${row.question}`} rows={2} placeholder={t("Write the answer once. Zeen uses it from now on.")} value={answer} onChange={(e) => setAnswer(e.target.value)} className="mt-3 text-[14px]!" />}
        {error && <div role="alert" className="mt-2 text-[13px] text-ember-text">{t(error)}</div>}
      </div>
      <div className="flex gap-[6px]">
        <PrimaryButton className="h-[34px]! text-[13px]!" disabled={busy} onClick={() => go("faq")}>{t("Save as FAQ")}</PrimaryButton>
        <GlassButton className="h-[34px]! text-[13px]!" disabled={busy} onClick={() => go("info")}>{t("Add to info")}</GlassButton>
        <GhostButton aria-label={`Dismiss: ${row.question}`} disabled={busy} onClick={async () => { await dismissUnansweredAction(agencyId, row.id); router.refresh(); }}>{t("Dismiss")}</GhostButton>
      </div>
    </div>
  );
}
