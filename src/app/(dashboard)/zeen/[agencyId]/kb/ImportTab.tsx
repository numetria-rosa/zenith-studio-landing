"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { Card, GlassButton, MonoLabel, Pill, PrimaryButton, ZIcon } from "@/components/zeen";
import { FeatureVote, type Vote } from "@/components/zeen/kb/FeatureVote";
import { uploadImportAction } from "./importActions";
import { voteFeatureAction } from "./actions";

export type ImportHistoryRow = { id: string; filename: string; summary: string; state: { text: string; tone: "amber" | "mint" | "dim" }; ago: string; reviewable: boolean };

const TONE = { amber: "text-amber", mint: "text-mint", dim: "text-dim" } as const;

function Soon({ icon, color, title, text, bullets, children }: { icon: "globe" | "doc"; color: string; title: string; text: string; bullets: string[]; children: React.ReactNode }) {
  return (
    <Card className="relative flex flex-col p-[22px]">
      <div className="flex items-start justify-between">
        <span className="inline-flex size-[42px] items-center justify-center rounded-xl border" style={{ background: `${color}1A`, borderColor: `${color}45`, color }}><ZIcon name={icon} size={20} /></span>
        <Pill color="#C7B0FF" dot>Coming soon</Pill>
      </div>
      <div className="mt-[14px] text-[17px] font-semibold">{title}</div>
      <div className="mt-[6px] text-[13.5px] leading-[1.55] text-mist">{text}</div>
      <ul className="m-0 mt-3 flex list-none flex-col gap-[6px] p-0">
        {bullets.map((b) => (
          <li key={b} className="flex gap-2 text-[13px] text-soft"><ZIcon name="check" size={14} strokeWidth={2.2} className="mt-[2px] shrink-0 text-mint" />{b}</li>
        ))}
      </ul>
      <div className="mt-auto pt-[18px]">{children}</div>
    </Card>
  );
}

/** The Import tab: the spreadsheet import (real), the two coming-soon imports with their "Would you use this?" votes, and the import history. */
export function ImportTab({ agencyId, votes, history }: { agencyId: string; votes: { website_import?: Vote; pdf_import?: Vote }; history: ImportHistoryRow[] }) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function upload(file: File | undefined) {
    if (!file) return;
    setBusy(true);
    setError("");
    const fd = new FormData();
    fd.set("file", file);
    const r = await uploadImportAction(agencyId, fd);
    setBusy(false);
    if (!r.ok) return setError(r.error);
    router.push(`/zeen/${agencyId}/kb/import/${r.id}`);
  }

  return (
    <>
      <div className="mb-4 flex items-center gap-[14px] rounded-[18px] border border-[rgba(92,200,255,0.22)] bg-[rgba(92,200,255,0.06)] px-5 py-4 text-[14px] leading-[1.5] text-soft">
        <ZIcon name="shield" size={20} className="shrink-0 text-cyan" />
        <span><b className="text-frost">Zeen only answers from your knowledge base.</b> Imports just help you fill it faster. Nothing is used until you&apos;ve checked it and it&apos;s live.</span>
      </div>
      <div className="grid grid-cols-3 items-stretch gap-4">
        <Card className="flex flex-col p-[22px]">
          <div className="flex items-start justify-between">
            <span className="inline-flex size-[42px] items-center justify-center rounded-xl border border-[rgba(61,220,151,0.4)] bg-[rgba(61,220,151,0.10)] text-mint-text"><ZIcon name="leads" size={20} /></span>
            <Pill color="#3DDC97" dot>Available</Pill>
          </div>
          <div className="mt-[14px] text-[17px] font-semibold">From a spreadsheet</div>
          <div className="mt-[6px] text-[13.5px] leading-[1.55] text-mist">Fill in our template (one row per trip, package or FAQ) and upload it. You check every row before anything goes live.</div>
          <div className="mt-auto flex flex-col gap-2 pt-[18px]">
            <GlassButton href={`/zeen/${agencyId}/kb/import/template`} download className="w-full">
              <ZIcon name="download" size={14} className="text-soft" />
              Download template
            </GlassButton>
            <PrimaryButton className="w-full" disabled={busy} onClick={() => input.current?.click()}>
              <ZIcon name="upload" size={14} strokeWidth={2} />
              {busy ? "Reading..." : "Upload a CSV"}
            </PrimaryButton>
            <input ref={input} type="file" accept=".csv,text/csv" aria-label="Upload a CSV" className="sr-only" onChange={(e) => { void upload(e.target.files?.[0]); e.target.value = ""; }} />
            {error ? <div role="alert" className="text-[12.5px] leading-[1.45] text-ember-text">{error}</div> : <div className="text-[12px] leading-[1.45] text-dim">Working in Excel? Choose File &gt; Save as &gt; CSV UTF-8. Files that use semicolons work too.</div>}
          </div>
        </Card>
        <Soon icon="globe" color="#5CC8FF" title="From your website" text="Paste your site link and Zeen drafts trips, packages and FAQs from your pages for you to check." bullets={["Reads your trip and price pages", "Re-checks for price changes", "You approve every item"]}>
          <FeatureVote initial={votes.website_import ?? null} onVote={(a) => voteFeatureAction(agencyId, "website_import", a)} />
        </Soon>
        <Soon icon="doc" color="#C7B0FF" title="From PDF brochures" text="Upload brochures or price lists and the prices, dates and inclusions are pulled out for you to check." bullets={["Works with multi-page brochures", "Highlights anything it couldn't read", "You approve every item"]}>
          <FeatureVote initial={votes.pdf_import ?? null} onVote={(a) => voteFeatureAction(agencyId, "pdf_import", a)} />
        </Soon>
      </div>
      <Card className="mt-[18px] overflow-hidden">
        <div className="px-5 py-4"><MonoLabel>Import history</MonoLabel></div>
        {history.length === 0 && <p className="m-0 border-t border-[rgba(255,255,255,0.06)] px-5 py-6 text-[14px] text-mist">No imports yet.</p>}
        {history.map((h) => (
          <div key={h.id} className="grid grid-cols-[minmax(0,1.4fr)_120px_minmax(0,1fr)_160px_120px] items-center gap-3 border-t border-[rgba(255,255,255,0.06)] px-5 py-[13px] text-[14px]">
            <span className="truncate font-mono text-[13px]">{h.reviewable ? <a href={`/zeen/${agencyId}/kb/import/${h.id}`} className="text-cyan-text no-underline">{h.filename}</a> : h.filename}</span>
            <span><Pill color="#C9CCD4">Spreadsheet</Pill></span>
            <span className="text-soft">{h.summary}</span>
            <span className={`text-[13px] ${TONE[h.state.tone]}`}>{h.state.text}</span>
            <span className="text-[13px] text-dim">{h.ago}</span>
          </div>
        ))}
      </Card>
    </>
  );
}
