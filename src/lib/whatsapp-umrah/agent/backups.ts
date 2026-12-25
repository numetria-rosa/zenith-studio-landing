import { draftRequest, parseDraft, type DraftInput, type DraftResult } from "./draft";
import { CORE_LANGUAGES, INTENTS, type AgentDraft, type GuardFailure } from "./types";

/* The backup drafters between Groq and Claude (the owner's decision, 2026-12-01: Mistral, then OpenRouter, free tiers for
   now, Claude last). A backup is used only when its key is set. It gets the same instructions and reply schema as Groq, and
   its drafts go through the same checks as everyone else's.
   Mistral: https://docs.mistral.ai/inference/conversations/structured-output/custom (response_format json_schema).
   OpenRouter: https://openrouter.ai/docs/api/reference/overview and .../docs/guides/routing/provider-selection.
   data_collection "deny" keeps customer messages away from providers that collect them (our DPA says no training), and
   require_parameters keeps to endpoints that really support the reply schema. Mistral's training switch is set in its console. */

type Provider = { name: "cerebras" | "mistral" | "openrouter"; url: string; keyEnv: string; onlyIf?: string; model: () => string; extra?: object; schema?: (s: object) => object };

/** Cerebras' strict mode has no type arrays: "nullable" is written as anyOf with a null branch (inference-docs.cerebras.ai/capabilities/structured-outputs,
    read 2026-12-02). Our schema, written for Groq, uses ["string", "null"], so it is rewritten for them. */
export function anyOfNullable(node: unknown): unknown {
  if (Array.isArray(node)) return node.map(anyOfNullable);
  if (!node || typeof node !== "object") return node;
  const { type, ...rest } = node as Record<string, unknown>;
  const walked = Object.fromEntries(Object.entries(rest).map(([k, v]) => [k, anyOfNullable(v)]));
  if (Array.isArray(type) && type.includes("null")) {
    const others = type.filter((t) => t !== "null");
    return { anyOf: [{ type: others.length === 1 ? others[0] : others, ...walked }, { type: "null" }] };
  }
  return type === undefined ? walked : { type, ...walked };
}

const PROVIDERS: Provider[] = [
  // inference-docs.cerebras.ai/api-reference/chat-completions, read 2026-12-02. reasoning_effort "low": the reply is short and
  // reasoning tokens count toward the limit and the cost.
  { name: "cerebras", url: "https://api.cerebras.ai/v1/chat/completions", keyEnv: "CEREBRAS_API_KEY", model: () => process.env.CEREBRAS_MODEL || "gpt-oss-120b", extra: { reasoning_effort: "low" }, schema: (s) => anyOfNullable(s) as object },
  { name: "mistral", url: "https://api.mistral.ai/v1/chat/completions", keyEnv: "MISTRAL_API_KEY", onlyIf: "MISTRAL_ENABLED", model: () => process.env.MISTRAL_MODEL || "mistral-small-latest" },
  { name: "openrouter", url: "https://openrouter.ai/api/v1/chat/completions", keyEnv: "OPENROUTER_API_KEY", onlyIf: "OPENROUTER_ENABLED", model: () => process.env.OPENROUTER_MODEL || "nvidia/nemotron-3.5-super-vl:free", extra: { provider: { data_collection: "deny", require_parameters: true } } },
];

export const BACKUP_TIMEOUT_MS = 12_000;
/** A service that is rate limited or down is left alone for this long, so customers don't wait on it again and again. */
export const REST_MS = 60_000;
// ponytail: remembered per server instance only; a shared store is worth it if many instances keep hitting a dead service.
const resting = new Map<string, number>();
export const wakeAll = () => resting.clear();

export type Backup = { name: Provider["name"]; model: string; draft: (input: DraftInput, failures: GuardFailure[]) => Promise<DraftResult> };

/** The backups that can be used right now, in order. Mistral and OpenRouter also need MISTRAL_ENABLED / OPENROUTER_ENABLED set to "true": their keys can sit
    in the environment (the owner keeps them) without being used, until Mistral is on paid pay-as-you-go. */
export function availableBackups(now = Date.now()): Backup[] {
  return PROVIDERS.filter((p) => process.env[p.keyEnv] && (!p.onlyIf || process.env[p.onlyIf] === "true") && (resting.get(p.name) ?? 0) <= now).map((p) => ({ name: p.name, model: p.model(), draft: (input, failures) => draftWith(p, input, failures) }));
}

/** The reply as our schema describes it, or null. Not every service enforces a schema strictly, and the checks and the
    dashboard rely on these fields. */
export function asDraft(value: unknown, languages: readonly string[]): AgentDraft | null {
  const d = value as Partial<AgentDraft> | null;
  if (!d || typeof d !== "object" || typeof d.reply !== "string" || !d.reply.trim()) return null;
  if (!languages.includes(d.language as string) || !(INTENTS as readonly string[]).includes(d.intent as string)) return null;
  if (typeof d.confidence !== "number" || typeof d.readyToBook !== "boolean" || !Array.isArray(d.kbIdsUsed) || !d.kbIdsUsed.every((x) => typeof x === "string")) return null;
  if (d.handoffReason !== null && typeof d.handoffReason !== "string") return null;
  if (d.leadFields !== null && typeof d.leadFields !== "object") return null;
  return d as AgentDraft;
}

async function draftWith(p: Provider, input: DraftInput, failures: GuardFailure[]): Promise<DraftResult> {
  const startedAt = Date.now();
  const fail = (error: string, rest: boolean): DraftResult => {
    if (rest) resting.set(p.name, Date.now() + REST_MS);
    return { ok: false, error: `${p.name}: ${error}`.slice(0, 500), latencyMs: Date.now() - startedAt };
  };
  try {
    const { system, user, schema: groqSchema, maxTokens } = draftRequest(input, failures);
    const schema = p.schema ? p.schema(groqSchema) : groqSchema;
    const res = await fetch(p.url, {
      method: "POST",
      headers: { Authorization: `Bearer ${process.env[p.keyEnv]}`, "Content-Type": "application/json" },
      body: JSON.stringify({ model: p.model(), messages: [{ role: "system", content: system }, { role: "user", content: user }], temperature: 0.3, max_tokens: maxTokens ?? 1500, response_format: { type: "json_schema", json_schema: { name: "agent_draft", strict: true, schema } }, ...p.extra }),
      signal: AbortSignal.timeout(BACKUP_TIMEOUT_MS),
    });
    if (!res.ok) return fail(`${res.status} ${await res.text()}`, true);
    const body = (await res.json()) as { choices?: { message?: { content?: string } }[]; usage?: { prompt_tokens?: number; completion_tokens?: number } };
    const content = body.choices?.[0]?.message?.content;
    let parsed: unknown = null;
    try {
      parsed = parseDraft(content ?? "");
    } catch {
      /* handled below */
    }
    const draft = asDraft(parsed, input.languages ?? CORE_LANGUAGES);
    // A badly formed reply is this one answer's fault, not a sign the service is down, so it isn't rested.
    if (!draft) return fail("the reply did not match the schema", false);
    return { ok: true, draft, promptTokens: body.usage?.prompt_tokens, completionTokens: body.usage?.completion_tokens, latencyMs: Date.now() - startedAt };
  } catch (err) {
    return fail(err instanceof Error ? err.message : "request failed", true);
  }
}
