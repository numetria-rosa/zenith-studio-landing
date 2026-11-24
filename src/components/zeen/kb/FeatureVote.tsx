"use client";

import { useState, useTransition } from "react";
import { GhostButton, GlassButton, PrimaryButton } from "../buttons";
import { ZIcon } from "../icons";

export type Vote = "YES" | "NO" | null;

/** The "Would you use this?" ask on a coming-soon feature: Yes or Not for me, then a thank-you with Undo. The vote is saved through `onVote` (null takes it back). */
export function FeatureVote({ initial, onVote }: { initial: Vote; onVote: (answer: Vote) => Promise<void> }) {
  const [vote, setVote] = useState<Vote>(initial);
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const cast = (next: Vote) => {
    const before = vote;
    setVote(next);
    setError("");
    start(async () => {
      try {
        await onVote(next);
      } catch {
        setVote(before);
        setError("That did not save. Please try again.");
      }
    });
  };

  if (vote === "YES")
    return (
      <div className="flex items-center gap-[10px] rounded-2xl border border-[rgba(61,220,151,0.3)] bg-[rgba(61,220,151,0.07)] p-[14px] text-[13.5px]">
        <ZIcon name="check" size={18} strokeWidth={2.2} className="shrink-0 text-mint" />
        <span className="flex-1">Thanks! We&apos;ll email you when it&apos;s ready.</span>
        <GhostButton className="h-7!" disabled={pending} onClick={() => cast(null)}>Undo</GhostButton>
      </div>
    );
  if (vote === "NO")
    return (
      <div className="flex items-center gap-[10px] rounded-2xl border border-[rgba(255,255,255,0.10)] bg-[rgba(255,255,255,0.03)] p-[14px] text-[13.5px] text-mist">
        <span className="flex-1">Got it, thanks for telling us.</span>
        <GhostButton className="h-7!" disabled={pending} onClick={() => cast(null)}>Undo</GhostButton>
      </div>
    );
  return (
    <div className="rounded-2xl border border-[rgba(199,176,255,0.25)] bg-[rgba(139,92,246,0.07)] p-[14px]">
      <div className="text-[14px] font-semibold">Would you use this?</div>
      <div className="mt-[3px] text-[12.5px] text-mist">Your answer decides if we build it next.</div>
      <div className="mt-3 flex gap-2">
        <PrimaryButton className="h-[38px]! flex-1 text-[13.5px]!" disabled={pending} onClick={() => cast("YES")}>Yes, I&apos;d use it</PrimaryButton>
        <GlassButton className="h-[38px]! flex-1 text-[13.5px]!" disabled={pending} onClick={() => cast("NO")}>Not for me</GlassButton>
      </div>
      {error && <div role="alert" className="mt-2 text-[12.5px] text-ember-text">{error}</div>}
    </div>
  );
}
