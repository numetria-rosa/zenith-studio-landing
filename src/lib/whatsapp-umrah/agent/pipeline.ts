import { languagesFor, loadVertical, offTopicRepliesFor, systemPromptFor } from "../vertical";
import { loadKbChunks, type RetrievedChunk } from "../kb/retrieve";
import { loadOccasions, occasionsPrompt } from "../occasions";
import { groupFrom, isKnowledgeGap, withNamedPackages, withoutEmojis } from "@/lib/zeen/agent-rules";
import { loadTravelContext, teamReasonFor, type TravelContext } from "@/lib/zeen/agent-travel";
import { basicLines, budgetTotal, customPrompt, customTurn, samePlace, type TripBrief } from "@/lib/zeen/custom-trip";
import { asksGroupPrice, byName, depositCheck, depositPrompt, exactQuoteCheck, fillRequest, monthAsked, priceFollowUp, quotePrompt, quoteTrip, seasonPriceCheck, tripsNamed, withFrom, withoutGeneralDeposit, withPackageName, writtenFiguresCheck, type QuoteOutcome } from "@/lib/zeen/trip-quote";
import { loadQuotes } from "../kb/quotes";
import { quoteRequest } from "../kb/quote-sentence";
import { containsSensitiveData, isIdentityQuestion, isOptOutMessage } from "./pre-guards";
import { plainHandoffReason, TECHNICAL_PROBLEM_REASON } from "./reasons";
import { guessLanguage } from "./language";
import { plainThousands } from "./digits";
import { applyPersona, LANGUAGE_NAMES, loadPersona, personaPrompt, replyLanguageAllowed, type Persona } from "./persona";
import { CANCELLATION_HOLDING, COMPLAINT_HOLDING, EMERGENCY_HOLDING, HOLDING_FOLLOW_UPS, HOLDING_MESSAGES, identityReply, SENSITIVE_DATA_REPLIES } from "./fixed-replies";
import { draftReply, type DraftInput, type DraftResult } from "./draft";
import { escalateDraft } from "./escalate";
import { availableBackups } from "./backups";
import { redactPersonal } from "./redact";
import { withoutRepeatedQuestion } from "./repeat-question";
import { runGuards } from "./guards";
import { db } from "@/lib/db";
import { HARD_HANDOFF_INTENTS, type AgentDraft, type LeadFields, type GuardFailure, type KbSource, type Language, type PipelineResult, type PromptRunRecord } from "./types";

const GROQ_MODEL = () => process.env.GROQ_MODEL || "openai/gpt-oss-20b";
const CLAUDE_MODEL = () => process.env.CLAUDE_MODEL || "claude-haiku-4-5-20251001";

// $/1M tokens, verified against console.groq.com/docs/models and
// claude.com/pricing (2026-09-28, see docs/unit-economics.md) - only for
// the two default models this product actually ships with. An
// env-configured different model just gets no cost estimate rather than a
// silently wrong one guessed from these numbers.
const KNOWN_PRICES_PER_1M: Record<string, { input: number; output: number }> = {
  "openai/gpt-oss-20b": { input: 0.075, output: 0.3 },
  "claude-haiku-4-5-20251001": { input: 1, output: 5 },
  // platform.claude.com/docs/en/about-claude/pricing, read 2026-11-09: Haiku 5.5 is $0.10 in / $0.50 out for prompts up to
  // 100,000 tokens (ours are about 5,000). Needed here so that setting CLAUDE_MODEL to it still counts toward the plan budget.
  "claude-haiku-5-5": { input: 0.1, output: 0.5 },
  // docs.mistral.ai/models/mistral-small-4-0-26-03, read 2026-12-01. Counted at the paid price even on the free tier, so
  // the plan budgets stay right when it moves to paid. A paid model not listed here would not count toward them: add it.
  "mistral-small-latest": { input: 0.15, output: 0.6 },
  // Cerebras' pay-as-you-go price from third-party price lists (artificialanalysis, computeprices), read 2026-12-02, NOT its own
  // page: confirm on cerebras.ai/pricing. Counted at this price even on the free tier, so the plan budgets stay right.
  "gpt-oss-120b": { input: 0.35, output: 0.75 },
};

export function estimateCostCents(model: string, inputTokens?: number, outputTokens?: number): number | undefined {
  // OpenRouter's ":free" models cost nothing.
  const price = model.endsWith(":free") ? { input: 0, output: 0 } : KNOWN_PRICES_PER_1M[model];
  if (!price || inputTokens === undefined || outputTokens === undefined) return undefined;
  const usd = (inputTokens / 1_000_000) * price.input + (outputTokens / 1_000_000) * price.output;
  return Math.round(usd * 100 * 100) / 100; // cents, 2 decimal places - these calls cost fractions of a cent
}

function toPromptRunRecord(stage: "DRAFT" | "ESCALATION", model: string, result: DraftResult, guardsTriggered: string[], promptVersion: string): PromptRunRecord {
  const inputTokens = result.ok ? result.promptTokens : undefined;
  const outputTokens = result.ok ? result.completionTokens : undefined;
  return {
    stage,
    model,
    promptVersion,
    inputTokens,
    outputTokens,
    latencyMs: result.latencyMs,
    costEstimateCents: estimateCostCents(model, inputTokens, outputTokens),
    guardsTriggered,
    error: result.ok ? undefined : result.error,
  };
}

/** Past this much of one message's time, no more free backups are tried: it goes straight to Claude. */
export const BACKUP_DEADLINE_MS = 25_000;

type Drafter = { name: string; model: string; draft: (input: DraftInput, failures: GuardFailure[]) => Promise<DraftResult> };
const groqDrafter = (): Drafter => ({ name: "groq", model: GROQ_MODEL(), // With a backup ready, a rate-limited Groq fails at once instead of waiting 2-8 seconds for its retry.
  draft: (input) => draftReply(input, undefined, availableBackups().length === 0) });
const claudeDrafter = (): Drafter => ({ name: "claude", model: CLAUDE_MODEL(), draft: (input, failures) => escalateDraft(input, failures) });
/** After Groq, in order: the free backups that have a key and aren't resting (backups.ts), and Claude last. */
const afterGroq = (startedAt: number): Drafter[] => [...(Date.now() - startedAt < BACKUP_DEADLINE_MS ? availableBackups() : []), claudeDrafter()];

const QUOTE_REMINDER = "THE CUSTOMER IS ASKING WHAT A TRIP COSTS FOR THEIR GROUP: you must fill tripQuote with what they said.";

/* Orchestrates one inbound message: pre-guards -> retrieval -> Groq draft
   -> post-guards -> Claude escalation on failure -> handoff if still
   failing. See CLAUDE.md and the spec's pipeline section. Callers (the
   webhook, the simulator) own everything DB-specific - conversation
   history lookup, usage metering, sending the result, logging
   WaPromptRun - this module is pure orchestration over already-fetched
   inputs, so the simulator can call it with zero WhatsApp involvement. */

function formatKbContext(chunks: RetrievedChunk[]): string {
  return chunks.map((c) => `[${c.id}] ${c.content}`).join("\n\n");
}

export type PipelineInput = {
  agencyId: string;
  customerMessage: string;
  conversationHistory?: string; // caller-formatted, e.g. "Customer: ...\nAI: ..."
  detectedLanguage?: Language; // fallback if a guard fires before the model reports one
  /** Which model writes the first draft. Groq by default; "claude" is for comparing the two (the retry is always Claude). */
  firstDrafter?: "groq" | "claude";
  knownFields?: LeadFields; // the same facts, structured (package preference, travellers), to price from
  brief?: TripBrief | null; // travel: the custom trip this chat is about, from earlier turns
  knownDetails?: string; // what earlier turns of this chat already told us, e.g. "2 travellers, Ramadan 2027" (see leadSummaryLine)
};

export async function runAgentPipeline(input: PipelineInput): Promise<PipelineResult> {
  const startedAt = Date.now();
  const fallbackLanguage: Language = input.detectedLanguage ?? "en";

  // Pre-guards: cheap, no LLM.
  if (isOptOutMessage(input.customerMessage)) {
    return { action: "handoff", reason: "customer opted out", holdingMessage: "", language: fallbackLanguage, intent: null, leadFields: null, guardsTriggered: ["opt_out"], promptRuns: [] };
  }
  if (containsSensitiveData(input.customerMessage)) {
    // CLAUDE.md 3.1: say the team will collect it securely, and hand off. In the customer's own language, read
    // from the message itself since the model hasn't run.
    const language = input.detectedLanguage ?? guessLanguage(input.customerMessage, languagesFor(await loadVertical(input.agencyId)));
    return {
      action: "handoff",
      reason: "customer sent what looks like a passport or card number",
      holdingMessage: SENSITIVE_DATA_REPLIES[language],
      language,
      intent: "other",
      leadFields: null,
      guardsTriggered: ["sensitive_data"],
      promptRuns: [],
    };
  }

  const persona = await loadPersona(input.agencyId);
  if (isIdentityQuestion(input.customerMessage)) {
    const language = input.detectedLanguage ?? guessLanguage(input.customerMessage, languagesFor(await loadVertical(input.agencyId)));
    return fixedReplyResult(identityReply(language, persona.agentName, persona.agencyName), language, "identity_question", "identity_question", persona, []);
  }

  const retrieval = await loadKbChunks(input.agencyId, input.customerMessage);
  // Everything the model may use besides the knowledge base chunks: the worked-out quotes table, the agency's
  // occasions calendar, and what this customer has already told us. All of it is the agency's or the customer's own
  // facts, so a reply may quote it (it joins the text the grounding check reads).
  const known = input.knownDetails ? `WHAT THE CUSTOMER HAS ALREADY TOLD US (do not ask for these again): ${input.knownDetails}.` : "";
  const quotes = await loadQuotes(input.agencyId);
  // When the message and what we already know name a package and a party size, the quote is worked out here and the
  // model is told to use exactly it (and the guards check the reply against the same numbers).
  const request = quoteRequest({ message: input.customerMessage, knownPackage: input.knownFields?.packagePreference, knownTravellers: input.knownFields?.travelers }, quotes.packages);
  const quoteLine = request ? `QUOTE FOR THIS CUSTOMER (worked out in code: when you state a total, deposit or balance for them, use exactly these figures): ${request.sentence}` : "";
  const vertical = await loadVertical(input.agencyId);
  const travel = vertical === "travel" ? await loadTravelContext(input.agencyId, input.customerMessage, input.knownFields) : null;
  const chat = { history: input.conversationHistory ?? "", customerMessage: input.customerMessage };
  const depositLine = travel ? depositPrompt(travel.trips, travel.packages, travel.currency, chat) : "";
  // In the middle of a custom trip the ready made ones are left out unless the client names one: they are most of the request, and
  // with the custom trip instructions it went over Groq's 8,000 tokens a minute (seen in tests, 2026-12-30).
  const catalogue = travel ? [...travel.trips, ...travel.packages] : [];
  const planning = !!travel?.custom && !!input.brief && !input.brief.done && !asksGroupPrice(input.customerMessage) && !tripsNamed(input.customerMessage, catalogue).length && !(travel?.trips ?? []).some((t) => samePlace(input.customerMessage, t.fields.destination.split(",")[0]!));
  // Outside a brief the request carries them all. When the message names a place or a trip, the ready made trips to other places are cut
  // down to their basic lines: still there to offer ("Greece" and a Santorini cruise), without the hotels, days and seasons.
  const there = new Set((travel?.trips ?? []).filter((t) => t.fields.destination.split(/[,&]/).some((d) => samePlace(input.customerMessage, d))).map((t) => t.id));
  for (const x of tripsNamed(input.customerMessage, catalogue)) there.add(x.id);
  for (const p of travel?.packages ?? []) if (there.has(p.id) && p.fields.tripRef) there.add(p.fields.tripRef);
  const asksPlace = !!travel?.custom && (there.size > 0 || [...travel.custom.places, ...travel.custom.notPlaces].some((p) => samePlace(input.customerMessage, p)));
  const isOther = (id: string) => catalogue.some((x) => x.id === id) && !there.has(id) && !there.has(travel?.packages.find((p) => p.id === id)?.fields.tripRef ?? "");
  const chunks = (retrieval.ok ? retrieval.chunks : [])
    .filter((c) => !planning || !catalogue.some((x) => x.id === c.documentId))
    .map((c) => (asksPlace && isOther(c.documentId) ? { ...c, content: basicLines(c.content) } : c))
    .filter((c) => c.content);
  const kbContext = formatKbContext(travel && depositLine ? withoutGeneralDeposit(chunks, [...travel.trips, ...travel.packages]) : chunks);
  const extraContext = [quotes.text, quoteLine, travel?.promptLine, travel?.matchLine, depositLine, occasionsPrompt(await loadOccasions(input.agencyId)), known, travel?.custom ? customPrompt(travel.custom, input.brief ?? null, travel.currency) : ""].filter(Boolean).join("\n\n");
  const prompt = systemPromptFor(vertical);
  // Contact details and names are taken out of the customer's own text before ANY model sees it (redact.ts). The checks below read the originals.
  const draftInput = { customerMessage: redactPersonal(input.customerMessage), kbContext, extraContext, conversationHistory: redactPersonal(input.conversationHistory ?? ""), persona: personaPrompt(persona), systemPrompt: prompt.text, languages: languagesFor(vertical), tripQuote: !!travel, customTrip: !!travel?.custom };
  const promptRuns: PromptRunRecord[] = [];

  let drafter = input.firstDrafter === "claude" ? claudeDrafter() : groqDrafter();
  let first = await drafter.draft(draftInput, []);
  // Groq is the cheap first drafter, but it can be down or rate limited (its free tier allows ~200,000 tokens a day,
  // about 40 of our messages). A customer must never get a "technical problem" because of that: the next in line drafts
  // instead, the free backups first and Claude last. All of them failing is the only case that hands off. Every failed
  // call is still logged, for the owner's stats and ours.
  if (!first.ok && drafter.name === "groq") {
    for (const next of afterGroq(startedAt)) {
      promptRuns.push(toPromptRunRecord("DRAFT", drafter.model, first, ["draft_error"], prompt.version));
      console.error(`[whatsapp-umrah pipeline] ${drafter.name} draft failed, drafting with ${next.name} instead:`, first.error);
      drafter = next;
      first = await drafter.draft(draftInput, []);
      if (first.ok) break;
    }
  }
  if (!first.ok) {
    promptRuns.push(toPromptRunRecord("DRAFT", drafter.model, first, ["draft_error"], prompt.version));
    console.error("[whatsapp-umrah pipeline] draft failed:", first.error); // the detail is for us; the owner gets a plain reason
    return handoffResult(TECHNICAL_PROBLEM_REASON, fallbackLanguage, ["draft_error"], null, promptRuns);
  }
  // A trip planned from scratch. A ready made trip or package named in tripQuote is priced as usual instead.
  const customRead = (d: AgentDraft) => {
    if (!travel?.custom || !d.customTrip || HARD_HANDOFF_INTENTS.includes(d.intent) || d.intent === "off_topic" || d.intent === "identity_question" || d.readyToBook) return null;
    return d.tripQuote?.trip && byName(d.tripQuote.trip, [...travel.trips, ...travel.packages], (x) => x.fields.name) ? null : d.customTrip;
  };
  const custom = customRead(first.draft);
  // The small model sometimes lists per-person prices and leaves the calculator out. It is asked once more, and told so.
  let calculatorSkipped = false;
  const asksNow = !!travel && !custom && !first.draft.tripQuote && asksGroupPrice(input.customerMessage);
  // The date or the head count sent on its own, after a price question, is the same request spread over two messages.
  const followUp = travel && !custom && !asksNow && !first.draft.tripQuote?.trip ? priceFollowUp(input.customerMessage, input.conversationHistory ?? "", travel.trips) : null;
  if (travel && !HARD_HANDOFF_INTENTS.includes(first.draft.intent) && (asksNow || followUp)) {
    const reminder = followUp ? `${QUOTE_REMINDER} They are still asking about ${followUp}; use what they said earlier in the conversation too.` : QUOTE_REMINDER;
    const nudged = { ...draftInput, extraContext: [extraContext, reminder].filter(Boolean).join("\n\n") };
    const again = await drafter.draft(nudged, []);
    // Each call is logged once, so its cost counts once: the one not kept here, the one kept after its checks below.
    if (again.ok && (followUp ? again.draft.tripQuote?.trip : again.draft.tripQuote)) {
      promptRuns.push(toPromptRunRecord("DRAFT", drafter.model, first, ["quote_skipped"], prompt.version));
      first = again;
    } else {
      promptRuns.push(toPromptRunRecord("DRAFT", drafter.model, again, ["quote_skipped"], prompt.version));
      // Left out twice. A group package written for exactly this group is a real price; otherwise a person works it out,
      // because the reply can promise a check with the team that nothing would then carry out (seen with the real model).
      // (A follow-up keeps its first draft instead: the checks below still hold its prices to the right season.)
      calculatorSkipped = asksNow && travel.matches.length === 0;
    }
  }
  // Travel: the model has read what the customer wants priced, and the sums are done here. A request that needs a person
  // never gets a total; one with a detail missing is told to ask for it.
  const dateFor = (d: AgentDraft) => monthAsked(input.customerMessage) ?? (d.tripQuote?.travelDate || d.leadFields?.travelDates || input.knownFields?.travelDates || null);
  const quote: QuoteOutcome = travel && !custom && !HARD_HANDOFF_INTENTS.includes(first.draft.intent) ? quoteTrip(fillRequest(first.draft.tripQuote, dateFor(first.draft), groupFrom(input.customerMessage)), travel.trips, travel.packages, travel.currency) : { kind: "none" };
  const promptContext = [extraContext, quotePrompt(quote)].filter(Boolean).join("\n\n");
  const finalInput = { ...draftInput, extraContext: promptContext };
  const check = (draft: AgentDraft): GuardFailure[] => {
    const failures = runGuards(draft, kbContext, input.customerMessage, promptContext, quotes.perPerson, quotes.packages);
    if (!travel || HARD_HANDOFF_INTENTS.includes(draft.intent)) return failures;
    const said = plainThousands(draft.reply, draft.language);
    const asked = plainThousands(input.customerMessage, draft.language);
    const figures = [writtenFiguresCheck(said, [kbContext, promptContext, asked, input.conversationHistory ?? ""]), exactQuoteCheck(said, quote, asked)];
    // A calculated quote is already in its own season, with its own deposit; any other price has to match the customer's trip and date.
    if (quote.kind !== "ok") figures.push(depositCheck(said, travel.trips, travel.packages, chat), seasonPriceCheck(said, travel.trips, { date: dateFor(draft), history: input.conversationHistory ?? "", asked: draft.tripQuote?.trip, customerMessage: asked }));
    return [...failures, ...figures.filter((f): f is GuardFailure => f !== null)];
  };

  // A calculated quote has its own date; any other price of a trip with seasons is a "from" price until there is one.
  const priced = (draft: AgentDraft) =>
    travel && quote.kind !== "ok" ? withFrom(draft.reply, travel.trips, travel.packages, { date: dateFor(draft), history: input.conversationHistory ?? "", asked: draft.tripQuote?.trip, language: draft.language }) : draft.reply;

  let firstFailures = check(first.draft);
  promptRuns.push(toPromptRunRecord("DRAFT", drafter.model, first, guardNames(firstFailures), prompt.version));
  // A language the agency has switched off goes to a person (no retry: a second draft would be in the same language).
  if (!replyLanguageAllowed(first.draft.language, persona)) return languageOffResult(first.draft, persona, promptRuns);
  // Two kinds of message are answered by fixed text, not by what the model wrote: "are you a bot?" (never claim to
  // be human) and anything off-topic (a polite refusal, because Meta bans open-ended chat). Neither hands off.
  const lang = first.draft.language;
  if (first.draft.intent === "identity_question") return fixedReplyResult(identityReply(lang, persona.agentName, persona.agencyName), lang, "identity_question", "identity_question", persona, promptRuns);
  if (first.draft.intent === "off_topic") return fixedReplyResult(offTopicRepliesFor(vertical)[lang], lang, "off_topic", "off_topic", persona, promptRuns);
  // Custom trip: code asks the next question, or closes with the agency's guide price and passes the brief on. The model's own
  // words are only kept when they pass every check, so a wrong one costs a sentence and never a wrong price or a second call.
  if (custom && travel?.custom) {
    const kept = firstFailures.every((f) => f.guard === "no_kb_source") ? // it states nothing to look up; numbers are still checked
      withoutEmojis(first.draft.reply) : null;
    const turn = customTurn({ settings: travel.custom, currency: travel.currency, saved: input.brief ?? null, read: custom, said: kept, message: input.customerMessage, language: lang });
    if (turn) {
      const b = turn.brief;
      const travelers = (b.adults ?? 0) + b.childAges.length + (b.childrenWithoutAge ?? 0);
      const own = { travelDates: b.dates, travelers: travelers || null, budgetGbp: budgetTotal(b, travel.currency), departureCity: b.departureCity, hotelTier: b.style, packagePreference: null };
      const leadFields = withKnown({ ...first.draft, leadFields: own as unknown as LeadFields }, input.knownFields).leadFields;
      const result = replyResult({ ...first.draft, reply: turn.text, leadFields }, `${drafter.name}:${drafter.model}`, guardNames(firstFailures), promptRuns, persona, await resolveSources(input.agencyId, kept ? first.draft.kbIdsUsed : []));
      return result.action === "reply" ? { ...result, brief: b, ...(turn.team ? { teamReason: turn.team } : {}) } : result;
    }
  }
  if (calculatorSkipped) return handoffResult("a price needs your team: Zeen couldn't work out the price for this group", lang, ["quote_needs_team"], withKnown(first.draft, input.knownFields), promptRuns);
  if (quote.kind === "team") {
    return handoffResult(`a price needs your team: ${quote.why}`, lang, ["quote_needs_team"], withKnown(first.draft, input.knownFields), promptRuns);
  }
  // Travel: a draft whose only fault is that it says "I'll check with the team" is the honest answer to something the
  // knowledge base does not cover. It still goes to the team, but the customer gets that reply (it names what they asked)
  // instead of the generic holding line, and no costlier model is asked to redraft it.
  if (travel && firstFailures.length > 0 && firstFailures.every((f) => f.guard === "hedge" || f.guard === "confidence") && !HARD_HANDOFF_INTENTS.includes(first.draft.intent)) {
    return withGap(travel, first.draft, handoffResult(plainHandoffReason(first.draft, firstFailures), lang, guardNames(firstFailures), withKnown(first.draft, input.knownFields), promptRuns, withoutEmojis(withoutClosingQuestion(priced(first.draft)))));
  }
  const reply = async (draft: AgentDraft, model: string, triggered: string[]) => {
    const sent = travel ? { ...draft, reply: withoutEmojis(withoutRepeatedQuestion(withPackageName(priced(draft), quote), input.conversationHistory ?? "")) } : draft;
    return withTeamReason(input.agencyId, travel, sent, replyResult(sent, model, triggered, promptRuns, persona, await resolveSources(input.agencyId, draft.kbIdsUsed)), quote);
  };
  // With a detail missing, even a clean first draft goes round again: it was written before anyone knew what to ask for.
  const firstClean = firstFailures.length === 0;
  const wrote = `${drafter.name}:${drafter.model}`;
  if (firstClean && quote.kind !== "ask") return reply(first.draft, wrote, []);

  // The first draft was written before the quote existed. The same cheap model gets one go with the calculated figures.
  if (quote.kind === "ok" || quote.kind === "ask") {
    const second = await drafter.draft(finalInput, firstFailures);
    const secondTry = second.ok ? check(second.draft) : null;
    promptRuns.push(toPromptRunRecord("DRAFT", drafter.model, second, secondTry ? guardNames(secondTry) : ["draft_error"], prompt.version));
    if (second.ok && secondTry!.length === 0 && replyLanguageAllowed(second.draft.language, persona)) return reply(second.draft, wrote, guardNames(firstFailures));
    if (firstClean) return reply(first.draft, wrote, []); // true as far as it goes, so no costlier retry
    if (secondTry?.length) firstFailures = secondTry;
  }

  // A draft that failed the checks goes down the same line: the free backups, then Claude. Every one of their drafts
  // passes the same checks before it can be sent. (The one that wrote the failing draft isn't asked again, except Claude.)
  let lastWrong: { draft: AgentDraft; failures: GuardFailure[] } | null = null;
  for (const next of afterGroq(startedAt).filter((n) => n.name === "claude" || n.name !== drafter.name)) {
    const escalated = await next.draft(finalInput, firstFailures);
    const failures = escalated.ok ? check(escalated.draft) : null;
    promptRuns.push(toPromptRunRecord("ESCALATION", next.model, escalated, guardNames(failures ?? firstFailures), prompt.version));
    if (!escalated.ok) {
      console.error(`[whatsapp-umrah pipeline] escalation to ${next.name} failed:`, escalated.error);
      continue;
    }
    if (failures!.length === 0) return reply(escalated.draft, `${next.name}:${next.model}`, guardNames(firstFailures));
    lastWrong = { draft: escalated.draft, failures: failures! };
  }

  if (!lastWrong) {
    // Groq's draft itself still carries real lead info even though it
    // failed a guard (e.g. a booking request that correctly hands off but
    // still stated the customer's budget/dates) - see leads.ts on why
    // this must not be thrown away.
    return withGap(travel, first.draft, handoffResult(plainHandoffReason(first.draft, firstFailures), first.draft.language, guardNames(firstFailures), withKnown(first.draft, input.knownFields), promptRuns));
  }
  return withGap(
    travel,
    lastWrong.draft,
    handoffResult(plainHandoffReason(lastWrong.draft, lastWrong.failures), lastWrong.draft.language, [...guardNames(firstFailures), ...guardNames(lastWrong.failures)], withKnown(lastWrong.draft, input.knownFields), promptRuns)
  );
}

/** Travel agencies: a quoted group package is listed as a source, and the owner's hand-off rules apply to the reply. */
async function withTeamReason(agencyId: string, travel: TravelContext | null, draft: AgentDraft, result: PipelineResult, quote: QuoteOutcome): Promise<PipelineResult> {
  if (!travel || result.action !== "reply") return result;
  const named = withNamedPackages(result.sources, result.text, travel.matches);
  // What the quote was calculated from is a source of the reply, whatever the model cited.
  const sources = quote.kind === "ok" && !named.some((s) => s.id === quote.source.id) ? [...named, quote.source] : named;
  // A committed booking goes to the team anyway.
  const reason = draft.readyToBook ? null : await teamReasonFor(agencyId, travel, plainThousands(result.text, result.language), draft.leadFields, sources, quote.kind === "ok" ? quote : undefined);
  return { ...result, sources, ...(reason ? { teamReason: reason } : {}) };
}

function withGap(travel: TravelContext | null, draft: AgentDraft, result: PipelineResult): PipelineResult {
  if (!travel || result.action !== "handoff") return result;
  return { ...result, knowledgeGap: isKnowledgeGap({ intent: draft.intent, kbIdsUsed: draft.kbIdsUsed, guards: result.guardsTriggered }) };
}

/** The draft with what the chat already told us filled in where the model left a field empty, so a hand-off's holding
    message does not ask again for dates or a party size the customer has given. */
function withKnown(draft: AgentDraft, known?: LeadFields): AgentDraft {
  if (!known) return draft;
  const own = Object.fromEntries(Object.entries(draft.leadFields ?? {}).filter(([, v]) => v !== null && v !== undefined && v !== ""));
  return { ...draft, leadFields: { ...known, ...own } as AgentDraft["leadFields"] };
}

function guardNames(failures: GuardFailure[]): string[] {
  return failures.map((f) => f.guard);
}

function replyResult(draft: AgentDraft, model: string, guardsTriggered: string[], promptRuns: PromptRunRecord[], persona: Persona, sources: KbSource[]): PipelineResult {
  // A customer who has committed to booking is a booking_interest lead whatever intent the model picked.
  const readyToBook = draft.readyToBook === true;
  return { action: "reply", text: applyPersona(draft.reply, persona), language: draft.language, intent: readyToBook ? "booking_interest" : draft.intent, leadFields: draft.leadFields, model, guardsTriggered, promptRuns, sources, readyToBook };
}

/** The knowledge-base items behind a reply: the chunk ids the model reports using, resolved to their documents,
    scoped to the agency, one entry per document. */
async function resolveSources(agencyId: string, chunkIds: string[]): Promise<KbSource[]> {
  if (chunkIds.length === 0) return [];
  const chunks = await db.waKbChunk.findMany({ where: { id: { in: chunkIds }, agencyId }, select: { document: { select: { id: true, kind: true, title: true } } } });
  const seen = new Set<string>();
  const sources: KbSource[] = [];
  for (const { document } of chunks) {
    if (seen.has(document.id)) continue;
    seen.add(document.id);
    sources.push({ id: document.id, kind: document.kind, title: document.title });
  }
  return sources;
}

function fixedReplyResult(text: string, language: Language, intent: "identity_question" | "off_topic", guard: string, persona: Persona, promptRuns: PromptRunRecord[]): PipelineResult {
  return { action: "reply", text: applyPersona(text, persona), language, intent, leadFields: null, model: "fixed", guardsTriggered: [guard], promptRuns, sources: [] };
}

function languageOffResult(draft: AgentDraft, persona: Persona, promptRuns: PromptRunRecord[]): PipelineResult {
  const names = persona.languages.map((l) => LANGUAGE_NAMES[l]).join(", ");
  return handoffResult(`customer wrote in ${LANGUAGE_NAMES[draft.language]}, which this agency has not enabled (it replies in: ${names})`, draft.language, ["language_disabled"], draft, promptRuns);
}

/** The holding message, plus a question for the customer when the handoff is only a knowledge gap or a technical
    problem (not a complaint, dispute, emergency, request for a person or a disabled language) and we still lack
    their dates or party size. */
export function holdingMessageFor(language: Language, guardsTriggered: string[], draft: AgentDraft | null): string {
  const intent = draft?.intent;
  if (intent === "cancellation_request") return CANCELLATION_HOLDING[language];
  if (intent === "complaint" || intent === "payment_dispute") return COMPLAINT_HOLDING[language];
  if (intent === "emergency") return EMERGENCY_HOLDING[language];
  const base = HOLDING_MESSAGES[language];
  const personNeeded = (draft && HARD_HANDOFF_INTENTS.includes(draft.intent)) || guardsTriggered.includes("language_disabled");
  const known = draft?.leadFields;
  if (personNeeded || (known?.travelDates && known?.travelers)) return base;
  return `${base} ${HOLDING_FOLLOW_UPS[language]}`;
}

/** The team follows up on a held question, so the model's own closing question ("which dates?") is dropped. Keeps the reply whole if it is all question. */
function withoutClosingQuestion(text: string): string {
  const cut = text.replace(/\s*[^.!?؟\n]*[?؟]\s*$/, "").trim();
  return cut || text;
}

function handoffResult(reason: string, language: Language, guardsTriggered: string[], draft: AgentDraft | null, promptRuns: PromptRunRecord[], holding?: string): PipelineResult {
  return {
    action: "handoff",
    reason,
    holdingMessage: holding ?? holdingMessageFor(language, guardsTriggered, draft),
    language,
    intent: draft?.intent ?? null,
    leadFields: draft?.leadFields ?? null,
    guardsTriggered,
    promptRuns,
  };
}
