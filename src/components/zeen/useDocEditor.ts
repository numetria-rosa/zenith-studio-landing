"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { saveInOrder } from "./saveInOrder";

export type SaveOutcome = { ok: true; id: string; status: "DRAFT" | "LIVE"; warning?: string } | { ok: false; error: string };
export type EditorNote = { kind: "saved" | "saving" | "error"; text: string };

/** The save behaviour every knowledge-base editor shares: a draft saves itself a moment after you stop typing (a live document only changes when you
    save it on purpose), the first save moves the address to the document's edit page, and Save / Publish go back to the list when they work. */
export function useDocEditor<T>({ value, initialId, initialStatus, canSave, autosave = true, save, editPath, doneHref }: { value: T; initialId: string | null; initialStatus: "DRAFT" | "LIVE" | null; canSave: boolean; /** Drafts save themselves while typing (default). Simple one-screen forms turn this off and save on the button. */ autosave?: boolean; save: (id: string | null, value: T, publish: boolean) => Promise<SaveOutcome>; editPath: (id: string) => string; doneHref: string }) {
  const router = useRouter();
  const [id, setId] = useState(initialId);
  const [busy, setBusy] = useState<"draft" | "publish" | null>(null);
  const [note, setNote] = useState<EditorNote | null>(null);
  const last = useRef(JSON.stringify(value));
  const [status, setStatus] = useState(initialStatus);
  const live = status === "LIVE";
  const fns = useRef({ save, editPath });
  useEffect(() => {
    fns.current = { save, editPath };
  });
  const [run] = useState(() => saveInOrder<T, SaveOutcome>(initialId));

  useEffect(() => {
    if (!autosave || live || !canSave || JSON.stringify(value) === last.current) return;
    const snapshot = JSON.stringify(value);
    const timer = setTimeout(async () => {
      if (snapshot === last.current) return;
      setNote({ kind: "saving", text: "Saving..." });
      const r = await run(fns.current.save, value, false, true);
      if (!r) return;
      if (!r.ok) return setNote({ kind: "error", text: r.error });
      last.current = snapshot;
      if (!id) {
        setId(r.id);
        window.history.replaceState(null, "", fns.current.editPath(r.id));
      }
      setNote({ kind: "saved", text: "Draft saved" });
    }, 1200);
    return () => clearTimeout(timer);
  }, [value, live, canSave, autosave, id, run]);

  async function saveNow(publish: boolean, stay = false) {
    setBusy(publish ? "publish" : "draft");
    setNote(null);
    const r = await run(save, value, publish);
    setBusy(null);
    if (!r) return;
    if (!r.ok) return setNote({ kind: "error", text: r.error });
    if (r.warning) return setNote({ kind: "error", text: r.warning });
    last.current = JSON.stringify(value);
    setStatus(r.status);
    setId(r.id);
    if (stay && !id) window.history.replaceState(null, "", editPath(r.id));
    if (stay) return setNote({ kind: "saved", text: publish ? "Live" : "Moved to drafts" });
    router.push(doneHref);
    router.refresh();
  }

  return { id, busy, note, live, status, saveNow };
}
