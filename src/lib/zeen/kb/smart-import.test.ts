import { describe, expect, it, vi } from "vitest";
import { parseCsv, readRows } from "./import";
import { FIELDS, cleanSuggestion, mappedCells, mappingProblem, matchByName, samplePrompt, suggestByName, suggestMapping } from "./smart-import";
import { smartImportAllowed, zeenPlan } from "../plans";
import type { TripFields } from "./trip";

const cells = parseCsv("Holiday;Adult rate;Length of stay;Internal code;Our cost\nBali Escape;1.190,50;7 nights;BAL-27;900\nRome;429;3;ROM-1;300");

describe("who gets Smart import", () => {
  it("is Agency Pro with an active subscription, and nobody else", () => {
    expect([zeenPlan("STARTER").smartImport, zeenPlan("GROWTH").smartImport]).toEqual([false, true]);
    expect(smartImportAllowed({ plan: "GROWTH", status: "ACTIVE" })).toBe(true);
    for (const sub of [{ plan: "STARTER" as const, status: "ACTIVE" }, { plan: "GROWTH" as const, status: "PAST_DUE" }, { plan: "GROWTH" as const, status: "CANCELLED" }, null]) expect(smartImportAllowed(sub)).toBe(false);
  });
});

describe("the AI's suggestion", () => {
  it("keeps only real fields of one kind, each once, on columns that exist", () => {
    const s = cleanSuggestion({ kind: "trip", matches: [{ column: 1, field: "name" }, { column: 2, field: "price_from_pp" }, { column: 3, field: "price_from_pp" }, { column: 4, field: "password" }, { column: 5, field: "total_price" }, { column: 9, field: "nights" }, { column: 0, field: "hotel" }] }, 5);
    expect(s).toEqual({ kind: "trip", mapping: ["name", "price_from_pp", null, null, null] });
    expect(cleanSuggestion({ kind: "people", matches: [] }, 5)).toBeNull();
    expect(cleanSuggestion("nonsense", 5)).toBeNull();
  });
  const reply = (content: string) => vi.fn(async () => new Response(JSON.stringify({ choices: [{ message: { content } }], usage: { prompt_tokens: 400, completion_tokens: 90 } }), { status: 200 })) as unknown as typeof fetch;
  it("is one request, with only the headings and three rows", async () => {
    vi.stubEnv("GROQ_API_KEY", "test-key");
    const fetcher = reply('{"kind":"trip","matches":[{"column":1,"field":"name"}]}');
    const long = parseCsv(["Holiday,Price", ...Array.from({ length: 50 }, (_, i) => `Trip ${i},${i}`)].join("\n"));
    const r = await suggestMapping(long, fetcher);
    expect(r.suggestion).toEqual({ kind: "trip", mapping: ["name", null] });
    expect([r.inputTokens, r.outputTokens]).toEqual([400, 90]);
    expect(fetcher).toHaveBeenCalledTimes(1);
    const sent = (fetcher as unknown as { mock: { calls: [string, { body: string }][] } }).mock.calls[0]![1].body;
    expect(sent).toContain("Trip 2");
    expect(sent).not.toContain("Trip 3");
    vi.unstubAllEnvs();
  });
  it("is simply absent when the service fails, answers nonsense or has no key", async () => {
    vi.stubEnv("GROQ_API_KEY", "test-key");
    for (const fetcher of [reply("not json"), vi.fn(async () => new Response("rate limited", { status: 429 })) as unknown as typeof fetch]) {
      const r = await suggestMapping(cells, fetcher);
      expect(r.suggestion).toBeNull();
    }
    vi.stubEnv("GROQ_API_KEY", "");
    expect((await suggestMapping(cells, reply("{}"))).error).toMatch(/not set/);
    vi.unstubAllEnvs();
  });
  it("never sends a passport or card number", () => {
    const p = samplePrompt(parseCsv("Name,Note\nSam,passport AB1234567\nKim,4242 4242 4242 4242"));
    expect(p).toContain("[withheld]");
    expect(p).not.toMatch(/AB1234567|4242/);
  });
  it("without AI, matches only headings that are certain", () => {
    expect(matchByName("trip", ["Trip name", "price_from_pp", "Price", "Nights", "nights"])).toEqual(["name", "price_from_pp", null, "nights", null]);
    expect(suggestByName(["Question", "Answer"]).kind).toBe("faq");
  });
});

describe("the owner's matches", () => {
  it("are checked again on the server", () => {
    expect(mappingProblem("trip", ["name", "price_from_pp", null, null, null], 5)).toBeNull();
    expect(mappingProblem("trip", [null, "price_from_pp", null, null, null], 5)).toMatch(/Trip name/);
    expect(mappingProblem("trip", ["name", "name", null, null, null], 5)).toMatch(/only be matched to one/);
    expect(mappingProblem("faq", ["question", "price_from_pp", null, null, null], 5)).toMatch(/doesn't belong/);
    expect(mappingProblem("trip", ["name"], 5)).toMatch(/Reload/);
    expect(mappingProblem("secret", ["name", null, null, null, null], 5)).toMatch(/Reload/);
  });
  it("have every value copied from the file by the ordinary reader, and nothing from an unmatched column", () => {
    const r = readRows(mappedCells("trip", ["name", "price_from_pp", "nights", null, null], cells));
    expect(r.rows.map((x) => x.issues)).toEqual([[], []]);
    const bali = r.rows[0]!.fields as TripFields;
    expect([bali.name, bali.seasons[0]!.adult, bali.nights, r.rows[0]!.rowNumber]).toEqual(["Bali Escape", 1190.5, 7, 2]);
    expect(JSON.stringify(r.rows)).not.toMatch(/BAL-27|"900"|:900/);
  });
  it("still flag cells pushed past the last heading, and rows with no name", () => {
    const r = readRows(mappedCells("trip", ["name", "price_from_pp"], parseCsv("A,B\nBali,1,090\n,500")));
    expect(r.rows[0]!.issues).toEqual(["Check columns"]);
    expect(r.skipped).toEqual([{ rowNumber: 3, reason: "No name" }]);
  });
  it("offer each kind's name field first, because every row needs it", () => {
    expect(Object.values(FIELDS).map((f) => f[0]!.key)).toEqual(["name", "name", "question", "title"]);
  });
});
