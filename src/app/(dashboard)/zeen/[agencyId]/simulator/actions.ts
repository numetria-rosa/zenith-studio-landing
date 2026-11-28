"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { runAgentPipeline } from "@/lib/whatsapp-umrah/agent/pipeline";
import type { KbSource, LeadFields } from "@/lib/whatsapp-umrah/agent/types";
import { simulatorBlocked } from "@/lib/whatsapp-umrah/entitlements";
import { leadSummaryLine, mergeLeadFields } from "@/lib/whatsapp-umrah/leads";
import { BOOKING_READY_REASON } from "@/lib/whatsapp-umrah/agent/reasons";
import { requireTravelMember } from "@/lib/zeen/access";
import { recordUnanswered } from "@/lib/zeen/agent-travel";
import { MAX_SIM_MESSAGE, simHistory, simKnown, type SimTurn } from "@/lib/zeen/simulator";

export type SimReply =
  | { ok: false; error: string }
  | { ok: true; text: string; seconds: number; sources: KbSource[]; /** Set when a person would be brought in. */ teamReason: string | null; handedOver: boolean; addedToUnanswered: boolean; known: LeadFields };

/** One test message through the same agent a customer reaches, against the same knowledge base. Nothing is sent to WhatsApp,
    no chat or lead is saved and no reply is metered. The model cost is still logged, so tests count toward the AI budget. */
export async function simulateAction(agencyId: string, message: string, history: SimTurn[], known: LeadFields): Promise<SimReply> {
  const { agency } = await requireTravelMember(agencyId);
  const text = typeof message === "string" ? message.trim() : "";
  if (!text) return { ok: false, error: "Write a message first." };
  if (text.length > MAX_SIM_MESSAGE) return { ok: false, error: `Keep a test message under ${MAX_SIM_MESSAGE} characters.` };
  const blocked = await simulatorBlocked(agency.id);
  if (blocked) return { ok: false, error: blocked };

  const before = simKnown(known);
  const started = Date.now();
  const result = await runAgentPipeline({ agencyId: agency.id, customerMessage: text, conversationHistory: simHistory(history), knownDetails: leadSummaryLine(before), knownFields: before });
  const seconds = Math.round((Date.now() - started) / 100) / 10;
  if (result.promptRuns.length > 0) {
    await db.waPromptRun.createMany({ data: result.promptRuns.map((r) => ({ agencyId: agency.id, stage: r.stage, model: r.model, promptVersion: r.promptVersion, inputTokens: r.inputTokens, outputTokens: r.outputTokens, latencyMs: r.latencyMs, costEstimateCents: r.costEstimateCents, guardsTriggered: r.guardsTriggered })) });
  }
  if (result.guardsTriggered.includes("draft_error")) return { ok: false, error: "The AI service didn't answer this time. Try again in a minute." };
  const addedToUnanswered = result.action === "handoff" && !!result.knowledgeGap && (await recordUnanswered(agency.id, text, "a Simulator test"));
  revalidatePath(`/zeen/${agencyId}`, "layout");

  const replied = result.action === "reply";
  return {
    ok: true,
    text: replied ? result.text : result.holdingMessage,
    seconds,
    sources: replied ? result.sources : [],
    teamReason: replied ? (result.readyToBook ? BOOKING_READY_REASON : (result.teamReason ?? null)) : result.reason,
    handedOver: !replied,
    addedToUnanswered,
    known: mergeLeadFields(before, result.leadFields),
  };
}
