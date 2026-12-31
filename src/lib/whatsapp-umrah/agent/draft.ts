import { DRAFT_SYSTEM_PROMPT } from "../../../../prompts/whatsapp-umrah/draft-system-v9";
import { CORE_LANGUAGES, INTENTS, type AgentDraft, type GuardFailure, type Language } from "./types";
import { CUSTOM_TRIP_SCHEMA } from "@/lib/zeen/custom-trip";
import { TRIP_QUOTE_SCHEMA } from "./quote-schema";

/* Draft step: Groq, strict JSON schema mode (constrained decoding - the
   model should not emit a schema-violating response, but see refusedDraft;
   documented at console.groq.com/docs/structured-outputs 2026-09-28). Uses a
   dedicated fetch rather than the shared groqChatCompletion helper in
   src/lib/groq.ts, since that helper only exposes loose json_object mode,
   not a schema - this pipeline's grounding/hard-rule enforcement depends
   on the output always being well-formed. Strict mode requires every
   property in "required" and no field omitted - optional fields are
   nullable types instead, per Groq's own documented constraint. */

const GROQ_API_BASE = "https://api.groq.com/openai/v1";
const DRAFT_MODEL = process.env.GROQ_MODEL || "openai/gpt-oss-20b";

const LEAD_FIELDS_SCHEMA = {
  type: ["object", "null"],
  properties: {
    travelDates: { type: ["string", "null"] },
    travelers: { type: ["integer", "null"] },
    budgetGbp: { type: ["integer", "null"] },
    departureCity: { type: ["string", "null"] },
    hotelTier: { type: ["string", "null"] },
    packagePreference: { type: ["string", "null"] },
  },
  required: ["travelDates", "travelers", "budgetGbp", "departureCity", "hotelTier", "packagePreference"],
  additionalProperties: false,
} as const;

const DRAFT_SCHEMA = {
  type: "object",
  properties: {
    reply: { type: "string" },
    language: { type: "string", enum: CORE_LANGUAGES as readonly Language[] },
    intent: { type: "string", enum: INTENTS },
    leadFields: LEAD_FIELDS_SCHEMA,
    handoffReason: { type: ["string", "null"] },
    confidence: { type: "number" },
    kbIdsUsed: { type: "array", items: { type: "string" } },
    readyToBook: { type: "boolean" },
  },
  required: ["reply", "language", "intent", "leadFields", "handoffReason", "confidence", "kbIdsUsed", "readyToBook"],
  additionalProperties: false,
} as const;

/** The prompt needs today's date to read "next month" or "this Ramadan". UK time, since that is the agency's. */
export const todayLine = () => `TODAY: ${new Date().toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "Europe/London" })}`;

export type DraftInput = {
  customerMessage: string;
  kbContext: string; // formatted "[chunk-id] content" blocks, see pipeline.ts
  extraContext?: string; // quotes table, occasions calendar and what we already know about the customer, as prompt text
  conversationHistory: string; // formatted recent turns, may be empty
  persona?: string; // the agency's style note, see persona.ts
  systemPrompt?: string; // the agency's vertical rules (see vertical.ts); the Umrah prompt when absent
  languages?: readonly Language[]; // what the model may reply in (see vertical.ts); the five core languages when absent
  tripQuote?: boolean; // travel: also read what the customer wants priced
  customTrip?: boolean; // travel, when the agency plans custom trips: also read what the customer wants planned
};

export type DraftResult = { ok: true; draft: AgentDraft; promptTokens?: number; completionTokens?: number; latencyMs: number } | { ok: false; error: string; latencyMs: number };

function apiKey(): string {
  const key = process.env.GROQ_API_KEY;
  if (!key) throw new Error("GROQ_API_KEY is not set");
  return key;
}

// tripQuote comes first on purpose: the output is written in this order, and asked for last the model often left it empty.
const schemaFor = (languages: readonly Language[], tripQuote: boolean, customTrip: boolean) => ({
  ...DRAFT_SCHEMA,
  properties: { ...(tripQuote ? { tripQuote: TRIP_QUOTE_SCHEMA } : {}), ...(customTrip ? { customTrip: CUSTOM_TRIP_SCHEMA } : {}), ...DRAFT_SCHEMA.properties, language: { type: "string", enum: languages } },
  required: [...(tripQuote ? ["tripQuote"] : []), ...(customTrip ? ["customTrip"] : []), ...DRAFT_SCHEMA.required],
});

/* Groq's default output limit is 1,024 tokens and gpt-oss reasons before it answers, which cut some travel replies off mid-answer
   (seen live, 2026-11-29; https://console.groq.com/docs/reasoning). Only travel is raised; Umrah's requests are unchanged. */
const TRAVEL_MAX_COMPLETION_TOKENS = 2048;

async function callGroq(userPrompt: string, model: string, systemPrompt: string, schema: object, maxTokens?: number): Promise<Response> {
  return fetch(`${GROQ_API_BASE}/chat/completions`, {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey()}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      model,
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: userPrompt },
      ],
      temperature: 0.3,
      ...(maxTokens ? { max_completion_tokens: maxTokens } : {}),
      response_format: { type: "json_schema", json_schema: { name: "agent_draft", strict: true, schema } },
    }),
  });
}

/** What Groq and the backups (backups.ts) are asked: the same instructions, facts and reply schema. `failures` are the checks an
    earlier draft failed. */
export function draftRequest(input: DraftInput, failures: GuardFailure[] = []) {
  const retry = failures.length > 0 ? `\n\nA FIRST ATTEMPT AT THIS FAILED THESE CHECKS - do not repeat the same mistake:\n${failures.map((f) => `- ${f.guard}: ${f.detail}`).join("\n")}` : "";
  return {
    system: input.systemPrompt ?? DRAFT_SYSTEM_PROMPT,
    user: `${input.persona ? `${input.persona}\n\n` : ""}${todayLine()}\n\nKNOWLEDGE BASE:\n${input.kbContext || "(nothing retrieved for this question)"}\n\n${input.extraContext ? `${input.extraContext}\n\n` : ""}RECENT CONVERSATION:\n${input.conversationHistory || "(no prior messages)"}\n\nCUSTOMER MESSAGE:\n${input.customerMessage}${retry}`,
    schema: schemaFor(input.languages ?? CORE_LANGUAGES, !!input.tripQuote, !!input.customTrip),
    maxTokens: input.tripQuote ? TRAVEL_MAX_COMPLETION_TOKENS : undefined,
  };
}

/** The model's JSON answer. The small models sometimes escape a line break twice, and the customer would read "\n" in the message (seen in tests, 2026-12-25). */
export const parseDraft = (content: string): unknown => JSON.parse(content.replace(/\\\\n/g, "\\n"));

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

/** Groq sometimes writes an answer outside its own strict schema (null for an empty list, a field left out) and then refuses it with
    a 400, giving the answer back in "failed_generation" (seen live, 2026-12-30; https://console.groq.com/docs/structured-outputs).
    It is used when every field we rely on is there: tripQuote and customTrip are read by code that drops anything unexpected. */
export function refusedDraft(status: number, body: string, languages: readonly string[]): AgentDraft | null {
  if (status !== 400) return null;
  try {
    const { error } = JSON.parse(body) as { error?: { code?: string; failed_generation?: string } };
    return error?.code === "json_validate_failed" ? asDraft(parseDraft(error.failed_generation ?? ""), languages) : null;
  } catch {
    return null;
  }
}

/** `waitOnRateLimit` false: a rate-limited Groq fails at once, so the next provider answers instead of the customer waiting. */
export async function draftReply(input: DraftInput, model = DRAFT_MODEL, waitOnRateLimit = true): Promise<DraftResult> {
  const { system: systemPrompt, user: userPrompt, schema, maxTokens } = draftRequest(input);
  const startedAt = Date.now();

  try {
    let res = await callGroq(userPrompt, model, systemPrompt, schema, maxTokens);
    // A rate limit here is a real, expected condition on a normal (not
    // enterprise) Groq account under real traffic, not just a test
    // artifact - one retry after Groq's own suggested wait, then give up
    // to escalation/handoff rather than blocking the customer indefinitely.
    if (res.status === 429 && waitOnRateLimit) {
      const body = await res.clone().json().catch(() => null);
      const waitMs = Math.min(Number(body?.error?.message?.match(/try again in ([\d.]+)s/)?.[1] ?? 2) * 1000, 8000);
      await new Promise((resolve) => setTimeout(resolve, waitMs));
      res = await callGroq(userPrompt, model, systemPrompt, schema, maxTokens);
    }
    if (!res.ok) {
      const text = await res.text();
      const draft = refusedDraft(res.status, text, input.languages ?? CORE_LANGUAGES);
      // No token count comes with a refusal, so it is estimated (about 4 characters a token) to keep the plan's AI budget honest.
      if (draft) return { ok: true, draft, promptTokens: Math.ceil((systemPrompt.length + userPrompt.length + JSON.stringify(schema).length) / 4), completionTokens: Math.ceil(text.length / 4), latencyMs: Date.now() - startedAt };
      return { ok: false, error: `${res.status} ${text}`, latencyMs: Date.now() - startedAt };
    }
    const body = (await res.json()) as { choices?: { message?: { content?: string } }[]; usage?: { prompt_tokens?: number; completion_tokens?: number } };
    const content = body.choices?.[0]?.message?.content;
    if (!content) return { ok: false, error: "empty response from Groq", latencyMs: Date.now() - startedAt };
    const parsed = parseDraft(content) as AgentDraft;
    return { ok: true, draft: parsed, promptTokens: body.usage?.prompt_tokens, completionTokens: body.usage?.completion_tokens, latencyMs: Date.now() - startedAt };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "Groq draft request failed", latencyMs: Date.now() - startedAt };
  }
}
