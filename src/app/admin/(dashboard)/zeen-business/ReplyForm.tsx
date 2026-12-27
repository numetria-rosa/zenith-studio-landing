"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";

/* Keeps what was typed when sending fails, which a plain form with a redirect would lose. */
export function ReplyForm({ id, to, subject, body, send }: { id: string; to: string; subject: string; body: string; send: (id: string, subject: string, body: string) => Promise<string | null> }) {
  const router = useRouter();
  const [s, setS] = useState(subject);
  const [b, setB] = useState(body);
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setResult(null);
    start(async () => {
      const problem = await send(id, s, b).catch(() => "The email may not have been sent. Check your mailbox for the copy before trying again.");
      setResult(problem ? { ok: false, text: problem } : { ok: true, text: `Sent to ${to}. A copy is in your hello@ mailbox.` });
      if (!problem) router.refresh();
    });
  }

  return (
    <form onSubmit={submit} className="form" style={{ marginTop: 26 }}>
      <label className="eyebrow" htmlFor="rsub">Reply to {to}</label>
      <input id="rsub" className="ta" value={s} maxLength={200} onChange={(e) => setS(e.target.value)} />
      <textarea aria-label="Message" className="ta" rows={18} value={b} onChange={(e) => setB(e.target.value)} />
      <p className="muted" style={{ fontSize: 13 }}>Paste your links where it says [demo link] and [checkout link]. It is sent from hello@zenith-studio.site.</p>
      <button className="btn go" type="submit" disabled={pending} style={{ alignSelf: "flex-start" }}>{pending ? "Sending" : "Send reply"}</button>
      {result && <p role="status" style={{ color: result.ok ? "var(--mint-t)" : "var(--amber-t)" }}>{result.text}</p>}
    </form>
  );
}
