/** A new document has no id until its first save answers. Saves run one after another and share the id that comes back, so typing or
    pressing Save during a slow first save updates that document instead of creating a second one. A save the owner asked for replaces
    any autosave still waiting, so an old draft can never land after "Publish". `null` means an autosave was skipped. */
export function saveInOrder<T, R extends { ok: true; id: string } | { ok: false }>(initialId: string | null) {
  let id = initialId;
  let tail: Promise<unknown> = Promise.resolve();
  let asked = 0;
  return (save: (id: string | null, value: T, publish: boolean) => Promise<R>, value: T, publish: boolean, auto = false): Promise<R | null> => {
    if (auto && asked) return Promise.resolve(null);
    if (!auto) asked++;
    const job = tail.then(async () => {
      if (auto && asked) return null;
      try {
        const r = await save(id, value, publish);
        if (r.ok) id = r.id;
        return r;
      } finally {
        if (!auto) asked--;
      }
    });
    tail = job.catch(() => {});
    return job;
  };
}
