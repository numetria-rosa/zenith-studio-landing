"use client";

import { useState, useTransition } from "react";
import { Card, FOCUS, PrimaryButton, cx } from "@/components/zeen";
import { useT } from "@/components/wa/i18n";
import { TERMS_ITEMS } from "@/lib/whatsapp-umrah/terms";
import { acceptTermsAction } from "./actions";

/** Shown instead of the app until the owner has accepted the current terms (same statements and record as the Umrah product). */
export function TermsGate({ agencyId }: { agencyId: string }) {
  const t = useT();
  const [ticked, setTicked] = useState<string[]>([]);
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const all = TERMS_ITEMS.every((i) => ticked.includes(i.id));

  return (
    <Card as="form" className="mx-auto max-w-[640px] p-8" action={(fd: FormData) => start(async () => { try { await acceptTermsAction(agencyId, fd); } catch (e) { setError(e instanceof Error ? e.message : "Something went wrong."); } })}>
      <h1 className="m-0 text-[22px] font-semibold">{t("Before Zeen goes live")}</h1>
      <p className="mt-2 text-[14px] leading-6 text-dim">
        {t("Please confirm each point. We record the date, who accepted and the version.")}{" "}
        <a href="/whatsapp-umrah/dpa" target="_blank" rel="noreferrer" className={cx("text-cyan-text underline", FOCUS)}>{t("Read the full Data Processing Agreement")}</a>.
      </p>
      <ul className="m-0 mt-6 list-none space-y-4 p-0">
        {TERMS_ITEMS.map((i) => (
          <li key={i.id}>
            <label className="flex cursor-pointer items-start gap-3 text-[14px] leading-6 text-soft">
              <input type="checkbox" name="accept" value={i.id} className="mt-[5px] size-4 accent-mint" checked={ticked.includes(i.id)} onChange={(e) => setTicked((t) => (e.target.checked ? [...t, i.id] : t.filter((x) => x !== i.id)))} />
              <span>{t(i.text)}</span>
            </label>
          </li>
        ))}
      </ul>
      {error && <p role="alert" className="mt-4 text-[13px] text-ember-text">{t(error)}</p>}
      <PrimaryButton type="submit" disabled={!all || pending} className="mt-6">
        {pending ? t("Saving...") : t("Accept and continue")}
      </PrimaryButton>
    </Card>
  );
}
