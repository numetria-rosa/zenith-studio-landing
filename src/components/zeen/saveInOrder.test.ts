import { describe, expect, it } from "vitest";
import { saveInOrder } from "./saveInOrder";

/** A slow server: every save without an id creates a document. */
function server() {
  const docs: Record<string, { value: string; live: boolean }> = {};
  const save = async (id: string | null, value: string, live: boolean) => {
    await new Promise((r) => setTimeout(r, 5));
    const key = id ?? `doc${Object.keys(docs).length + 1}`;
    docs[key] = { value, live };
    return { ok: true as const, id: key };
  };
  return { docs, save };
}

describe("saveInOrder", () => {
  it("keeps one document when edits arrive during the first save", async () => {
    const { docs, save } = server();
    const run = saveInOrder<string, Awaited<ReturnType<typeof save>>>(null);
    await Promise.all([run(save, "a", false, true), run(save, "ab", false, true)]);
    expect(docs).toEqual({ doc1: { value: "ab", live: false } });
  });
  it("never lets an autosave undo a publish", async () => {
    const { docs, save } = server();
    const run = saveInOrder<string, Awaited<ReturnType<typeof save>>>(null);
    const results = await Promise.all([run(save, "a", false, true), run(save, "ab", false, true), run(save, "abc", true), run(save, "ab", false, true)]);
    expect(docs).toEqual({ doc1: { value: "abc", live: true } });
    expect(results[3]).toBeNull();
  });
  it("carries on after a failed save", async () => {
    let calls = 0;
    const run = saveInOrder<string, { ok: true; id: string }>("x");
    const save = async () => { if (++calls === 1) throw new Error("offline"); return { ok: true as const, id: "x" }; };
    await expect(run(save, "a", false)).rejects.toThrow("offline");
    await expect(run(save, "b", false, true)).resolves.toEqual({ ok: true, id: "x" });
  });
});
