import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AgentDraft } from "./types";

/* The backups between Groq and Claude: who is asked, in what order, what is sent to them and what is accepted back.
   Groq and Claude are scripted; Mistral and OpenRouter are the real backups.ts against a fake network. */

const model = vi.hoisted(() => ({ groq: [] as unknown[], claude: [] as unknown[] }));
const next = (queue: unknown[]) => {
  const draft = queue.shift();
  return draft ? { ok: true, draft, latencyMs: 1 } : { ok: false, error: "429 rate limit", latencyMs: 0 };
};
vi.mock("./draft", async (original) => ({ ...(await original<typeof import("./draft")>()), draftReply: async () => next(model.groq) }));
vi.mock("./escalate", () => ({ escalateDraft: async () => next(model.claude) }));
vi.mock("../kb/retrieve", () => ({ loadKbChunks: async () => ({ ok: true, chunks: [{ id: "c1", documentId: "t1", content: "FAQ: How much is the deposit? Answer: The deposit is £150 per person.", distance: 0 }] }) }));
vi.mock("@/lib/db", () => ({ db: { waAgency: { findUnique: async () => ({ name: "Bluewave", vertical: "umrah", agentSettings: null }) }, waKbChunk: { findMany: async () => [] }, waOccasion: { findMany: async () => [] }, waKbDocument: { findMany: async () => [] } } }));

import { asDraft, parseDraft, refusedDraft } from "./draft";
import { anyOfNullable, availableBackups, REST_MS, wakeAll } from "./backups";
import { BACKUP_DEADLINE_MS, runAgentPipeline } from "./pipeline";

const draft = (reply: string, over: Partial<AgentDraft> = {}): AgentDraft => ({ reply, language: "en", intent: "pricing", leadFields: null, handoffReason: null, confidence: 0.9, kbIdsUsed: ["c1"], readyToBook: false, ...over });
const right = () => draft("The deposit is £150 per person.");
const wrong = () => draft("The deposit is £999 per person.");

type Sent = { url: string; auth: string; body: Record<string, unknown> & { messages: { content: string }[] } };
let sent: Sent[] = [];
/** What each service answers: a draft, a raw string, or an HTTP status. */
let answers: { cerebras?: unknown[]; mistral: unknown[]; openrouter: unknown[] };
const ask = () => runAgentPipeline({ agencyId: "a1", customerMessage: "How much is the deposit?" });
const asked = () => sent.map((s) => (s.url.includes("cerebras") ? "cerebras" : s.url.includes("mistral") ? "mistral" : "openrouter"));

beforeEach(() => {
  model.groq = [];
  model.claude = [];
  sent = [];
  answers = { mistral: [], openrouter: [] };
  wakeAll();
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.stubEnv("CEREBRAS_API_KEY", "");
  vi.stubEnv("MISTRAL_API_KEY", "m-key");
  vi.stubEnv("MISTRAL_ENABLED", "true");
  vi.stubEnv("OPENROUTER_ENABLED", "true");
  vi.stubEnv("OPENROUTER_API_KEY", "o-key");
  vi.stubEnv("MISTRAL_MODEL", "");
  vi.stubEnv("OPENROUTER_MODEL", "");
  vi.stubGlobal("fetch", async (url: string, init: { headers: Record<string, string>; body: string }) => {
    sent.push({ url, auth: init.headers.Authorization!, body: JSON.parse(init.body) });
    const a = answers[url.includes("cerebras") ? "cerebras" : url.includes("mistral") ? "mistral" : "openrouter"]?.shift() ?? 429;
    if (typeof a === "number") return new Response("rate limited", { status: a });
    return new Response(JSON.stringify({ choices: [{ message: { content: typeof a === "string" ? a : JSON.stringify(a) } }], usage: { prompt_tokens: 1000, completion_tokens: 100 } }), { status: 200 });
  });
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("Cerebras", () => {
  it("is asked first when it has a key, with nullable written as anyOf and the reasoning kept low", async () => {
    vi.stubEnv("CEREBRAS_API_KEY", "c-key");
    answers.cerebras = [right()];
    const r = await ask();
    expect(asked()).toEqual(["cerebras"]);
    expect(r).toMatchObject({ action: "reply", model: "cerebras:gpt-oss-120b" });
    expect(sent[0]!.url).toBe("https://api.cerebras.ai/v1/chat/completions");
    expect(sent[0]!.body.reasoning_effort).toBe("low");
    expect(JSON.stringify(sent[0]!.body)).not.toContain('"type":["string","null"]');
    expect(JSON.stringify(sent[0]!.body)).toContain('"anyOf":[{"type":"string"},{"type":"null"}]');
    // Counted at the paid price: 1,000 in and 100 out.
    expect(r.promptRuns.at(-1)!.costEstimateCents).toBe(0.04);
  });
  it("anyOfNullable rewrites nested nullable types and leaves the rest", () => {
    expect(anyOfNullable({ type: "object", properties: { a: { type: ["integer", "null"] }, b: { type: "string", enum: ["x"] } } })).toEqual({ type: "object", properties: { a: { anyOf: [{ type: "integer" }, { type: "null" }] }, b: { type: "string", enum: ["x"] } } });
  });
});

describe("what the models are sent", () => {
  it("has the customer's phone, email and name taken out, in the message and the history", async () => {
    answers.mistral = [right()];
    await runAgentPipeline({ agencyId: "a1", customerMessage: "Deposit? call 07700 900123, I'm aisha@example.com", conversationHistory: "Customer: my name is Aisha Khan" });
    const prompt = sent[0]!.body.messages[1]!.content;
    expect(prompt).not.toMatch(/07700|aisha@|Khan/);
    expect(prompt).toContain("[phone removed]");
  });
});

describe("which backups are used", () => {
  it("never uses Mistral or OpenRouter with a key but without their ENABLED switch", () => {
    vi.stubEnv("MISTRAL_ENABLED", "");
    vi.stubEnv("OPENROUTER_ENABLED", "");
    expect(availableBackups()).toEqual([]);
  });
  it("are only those with a key, Mistral first", () => {
    expect(availableBackups().map((b) => b.name)).toEqual(["mistral", "openrouter"]);
    vi.stubEnv("MISTRAL_API_KEY", "");
    expect(availableBackups().map((b) => b.name)).toEqual(["openrouter"]);
    vi.stubEnv("OPENROUTER_API_KEY", "");
    expect(availableBackups()).toEqual([]);
  });
});

describe("when Groq fails", () => {
  it("Mistral answers, with the same instructions and a strict reply schema, and Claude isn't called", async () => {
    answers.mistral = [right()];
    model.claude = [right()];
    const r = await ask();
    expect(r).toMatchObject({ action: "reply", model: "mistral:mistral-small-latest" });
    expect(asked()).toEqual(["mistral"]);
    expect(model.claude).toHaveLength(1);
    expect(sent[0]!.url).toBe("https://api.mistral.ai/v1/chat/completions");
    expect(sent[0]!.auth).toBe("Bearer m-key");
    expect(sent[0]!.body).toMatchObject({ model: "mistral-small-latest", response_format: { type: "json_schema", json_schema: { strict: true } } });
    expect(sent[0]!.body.messages[1]!.content).toContain("The deposit is £150 per person.");
    expect(r.promptRuns.map((p) => [p.stage, p.model])).toEqual([["DRAFT", "openai/gpt-oss-20b"], ["DRAFT", "mistral-small-latest"]]);
    // Counted at Mistral's paid price, so the plan budget holds when it moves to paid.
    expect(r.promptRuns[1]!.costEstimateCents).toBe(0.02);
  });
  it("then OpenRouter, only through providers that don't collect data, at no cost on a free model", async () => {
    answers.openrouter = [right()];
    const r = await ask();
    expect(asked()).toEqual(["mistral", "openrouter"]);
    expect(sent[1]!.body.provider).toEqual({ data_collection: "deny", require_parameters: true });
    expect(sent[0]!.body.provider).toBeUndefined();
    expect(r.action).toBe("reply");
    expect(r.promptRuns.at(-1)!.costEstimateCents).toBe(0);
  });
  it("then Claude, last", async () => {
    model.claude = [right()];
    const r = await ask();
    expect(asked()).toEqual(["mistral", "openrouter"]);
    expect(r).toMatchObject({ action: "reply", model: "claude:claude-haiku-4-5-20251001" });
  });
  it("and a person if every one fails", async () => {
    const r = await ask();
    expect(r.action).toBe("handoff");
    expect(r.promptRuns).toHaveLength(4);
  });
  it("with no backup keys, goes straight to Claude as before", async () => {
    vi.stubEnv("MISTRAL_API_KEY", "");
    vi.stubEnv("OPENROUTER_API_KEY", "");
    model.claude = [right()];
    expect((await ask()).action).toBe("reply");
    expect(sent).toEqual([]);
  });
});

describe("a draft that fails the checks", () => {
  it("is retried by the backups before Claude, told what was wrong", async () => {
    model.groq = [wrong()];
    answers.mistral = [right()];
    model.claude = [right()];
    const r = await ask();
    expect(r).toMatchObject({ action: "reply", model: "mistral:mistral-small-latest", text: expect.stringContaining("£150") });
    expect(sent[0]!.body.messages[1]!.content).toContain("A FIRST ATTEMPT AT THIS FAILED THESE CHECKS");
    expect(model.claude).toHaveLength(1);
  });
  it("is never sent when a backup invents a price too: the checks apply to every model", async () => {
    model.groq = [wrong()];
    answers.mistral = [wrong()];
    answers.openrouter = [wrong()];
    model.claude = [wrong()];
    const r = await ask();
    expect(r.action).toBe("handoff");
    expect(r.action === "handoff" && r.holdingMessage).not.toContain("999");
    expect(r.promptRuns.map((p) => p.stage)).toEqual(["DRAFT", "ESCALATION", "ESCALATION", "ESCALATION"]);
  });
});

describe("a service in trouble", () => {
  it("is left alone for a minute after a rate limit, then tried again", async () => {
    model.claude = [right(), right(), right()];
    await ask();
    expect(asked()).toEqual(["mistral", "openrouter"]);
    sent = [];
    await ask();
    expect(sent).toEqual([]);
    vi.useFakeTimers({ toFake: ["Date"], now: Date.now() + REST_MS + 1000 });
    await ask();
    expect(asked()).toEqual(["mistral", "openrouter"]);
  });
  it("is not rested over one badly formed reply", async () => {
    answers.mistral = ["Sorry, here is the answer: £150"];
    answers.openrouter = [right()];
    expect((await ask()).action).toBe("reply");
    expect(availableBackups().map((b) => b.name)).toEqual(["mistral", "openrouter"]);
  });
  it("is skipped once a message has taken too long, going straight to Claude", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: 1_000_000 });
    model.claude = [right()];
    // The clock passes the deadline while Groq is still working, before it fails.
    const run = ask();
    vi.setSystemTime(1_000_000 + BACKUP_DEADLINE_MS + 1);
    expect((await run).action).toBe("reply");
    expect(sent).toEqual([]);
  });
});

describe("what a backup sends back", () => {
  it("has real line breaks, also when the model escaped them twice", () => {
    const text = "We have two:\n\n- *Bali Escape*\n- *Maldives Overwater*";
    const once = JSON.stringify({ reply: text });
    expect(parseDraft(once)).toEqual({ reply: text });
    expect(parseDraft(once.replaceAll("\\n", "\\\\n"))).toEqual({ reply: text }); // word for word what the small model sent, 2026-12-25
  });
  it("is also read out of a Groq refusal, when the fields we rely on are there", () => {
    const refusal = (answer: unknown, code = "json_validate_failed") => JSON.stringify({ error: { code, message: "expected array, but got null", failed_generation: typeof answer === "string" ? answer : JSON.stringify(answer) } });
    const sent = { ...right(), tripQuote: { trip: "Bali Escape", adults: 2, childAges: null, extras: null } }; // as seen, 2026-12-30
    expect(refusedDraft(400, refusal(sent), ["en"])).toEqual(sent);
    expect(refusedDraft(400, refusal({ ...sent, intent: undefined }), ["en"])).toBeNull();
    expect(refusedDraft(400, refusal('{"reply":"cut o'), ["en"])).toBeNull();
    expect(refusedDraft(400, refusal(sent, "other"), ["en"])).toBeNull();
    expect(refusedDraft(413, refusal(sent), ["en"])).toBeNull();
    expect(refusedDraft(400, "not json", ["en"])).toBeNull();
  });
  it("is accepted only in the shape our checks rely on", () => {
    const good = right();
    expect(asDraft(good, ["en"])).toEqual(good);
    for (const bad of [null, "text", { ...good, reply: "  " }, { ...good, language: "nl" }, { ...good, intent: "poem" }, { ...good, kbIdsUsed: "c1" }, { ...good, readyToBook: "yes" }, { ...good, confidence: "high" }, { ...good, leadFields: "none" }]) expect(asDraft(bad, ["en"])).toBeNull();
  });
});
