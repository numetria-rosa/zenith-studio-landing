import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AgentDraft } from "@/lib/whatsapp-umrah/agent/types";
import { DEFAULT_RULES } from "./agent-rules";
import { emptyTrip } from "./kb/trip";

/* The whole agent around the calculator, with a scripted model: what reaches the customer when the model's own sum is wrong. */

const model = vi.hoisted(() => ({ groq: [] as unknown[], claude: [] as unknown[], prompts: [] as string[], rules: null as unknown, more: [] as object[] }));
const next = (queue: unknown[], input: { extraContext?: string }) => {
  model.prompts.push(input.extraContext ?? "");
  const draft = queue.shift();
  return draft ? { ok: true, draft, latencyMs: 1 } : { ok: false, error: "no more drafts", latencyMs: 0 };
};
vi.mock("@/lib/whatsapp-umrah/agent/draft", () => ({ draftReply: async (i: never) => next(model.groq, i) }));
vi.mock("@/lib/whatsapp-umrah/agent/escalate", () => ({ escalateDraft: async (i: never) => next(model.claude, i) }));
// No backup services here, whatever keys this computer has.
vi.mock("@/lib/whatsapp-umrah/agent/backups", () => ({ availableBackups: () => [] }));
vi.mock("@/lib/whatsapp-umrah/kb/retrieve", () => ({ loadKbChunks: async () => ({ ok: true, chunks: [{ id: "c1", documentId: "t1", content: "Trip: Bali Escape\nSeason Shoulder: dates 1 Apr – 30 Jun, adult £1,190 per person, child £830 per person\nDeposit: £200 per person", distance: 0 }] }) }));
vi.mock("@/lib/db", () => ({ db: { waAgency: { findUnique: async () => ({ name: "Bluewave", vertical: "travel", agentSettings: null }) }, waKbChunk: { findMany: async () => [] }, waOccasion: { findMany: async () => [] }, waKbDocument: { findMany: async () => [] } } }));
vi.mock("./agent-travel", async (original) => ({
  ...(await original<typeof import("./agent-travel")>()),
  loadTravelContext: async () => ({ rules: model.rules ?? DEFAULT_RULES, currency: "GBP", group: null, matches: [], fewLeft: [], promptLine: "", packages: [], trips: [{ id: "t1", fields: { ...emptyTrip(), name: "Bali Escape", deposit: 200, seasons: [...model.more, { name: "Shoulder", dates: "1 Apr – 30 Jun", adult: 1190, child: 830, single: 320 }] } }] }),
}));

import { runAgentPipeline } from "@/lib/whatsapp-umrah/agent/pipeline";

const ask = { trip: "Bali Escape", adults: 2, childAges: [6], childrenWithoutAge: null, travelDate: "14 June", room: null, extras: [] };
const draft = (reply: string, over: Partial<AgentDraft> = {}): AgentDraft => ({ reply, language: "en", intent: "pricing", leadFields: null, handoffReason: null, confidence: 0.9, kbIdsUsed: ["c1"], tripQuote: ask, ...over });
const run = (message = "Bali for 2 adults and a 6 year old on 14 June, how much?") => runAgentPipeline({ agencyId: "a1", customerMessage: message });

beforeEach(() => { model.groq = []; model.claude = []; model.prompts = []; model.rules = null; model.more = []; });

describe("a price question from a travel customer", () => {
  it("replaces the model's wrong sum with the calculated total", async () => {
    // £3,570 is three adults: the child was charged as an adult.
    model.groq = [draft("Your total is £3,570."), draft("Your total is *£3,210*, subject to availability.")];
    const r = await run();
    expect(r).toMatchObject({ action: "reply", text: "Your total is *£3,210*, subject to availability." });
    expect(model.prompts[0]).not.toContain("EXACT QUOTE");
    expect(model.prompts[1]).toContain("Total: £3,210");
    expect(r.action === "reply" && r.sources).toEqual([{ id: "t1", kind: "TRIP", title: "Bali Escape" }]);
  });
  it("never sends a wrong total: if every attempt is wrong, a person takes over", async () => {
    model.groq = [draft("Your total is £3,570."), draft("Your total is £3,200.")];
    model.claude = [draft("It comes to £3,190.")];
    const r = await run();
    expect(r.action).toBe("handoff");
    expect(r.action === "handoff" && r.holdingMessage).not.toMatch(/£/);
    expect(r.guardsTriggered).toEqual(expect.arrayContaining(["calculated_by_ai", "quote_missing"]));
  });
  it("uses one model call when the first answer is already exact", async () => {
    model.groq = [draft("Your total is £3,210.")];
    expect((await run()).action).toBe("reply");
    expect(model.prompts).toHaveLength(1);
  });
  it("asks for a missing detail, and rejects a total made up meanwhile", async () => {
    const noDate = { ...ask, travelDate: null };
    model.groq = [draft("That would be £3,210.", { tripQuote: noDate }), draft("Which date would you like to travel?", { tripQuote: noDate })];
    const r = await run("Bali for 2 adults and a 6 year old, how much?");
    expect(r).toMatchObject({ action: "reply", text: "Which date would you like to travel?" });
    expect(model.prompts[1]).toContain("NO TOTAL YET");
  });
  it("hands over, without any figure, when the price needs a person", async () => {
    model.groq = [draft("Your total is £4,000.", { tripQuote: { ...ask, extras: ["helicopter tour"] } })];
    const r = await run();
    expect(r).toMatchObject({ action: "handoff", guardsTriggered: ["quote_needs_team"] });
    expect(r.action === "handoff" && r.reason).toMatch(/extra that isn't priced.*helicopter tour/);
    expect(r.action === "handoff" && r.knowledgeGap).toBeFalsy();
  });
  it("rejects a sum even when the model didn't ask for a quote", async () => {
    model.groq = [draft("Two adults come to £2,380.", { tripQuote: null })];
    expect((await run()).action).toBe("handoff");
  });
  it("lets a real price through", async () => {
    model.groq = [draft("Adults are £1,190 per person.", { tripQuote: null })];
    expect((await run("How much per adult?")).action).toBe("reply");
  });
  it("says from when the price depends on a date nobody has given yet", async () => {
    model.more = [{ name: "Peak", dates: "1 Jul – 31 Aug", adult: 1490, child: 1040, single: 380 }];
    model.groq = [draft("*Bali Escape* is £1,190 per person. When would you like to travel?", { tripQuote: null, intent: "package_info" })];
    expect(await run("Do you have a honeymoon trip to Bali?")).toMatchObject({ action: "reply", text: "*Bali Escape* is from £1,190 per person. When would you like to travel?" });
    model.groq = [draft("*Bali Escape* is £1,190 per person. I'll check with the team about the spa.", { tripQuote: null, intent: "other", kbIdsUsed: [] })];
    expect(await run("Do you do Bali, and is there a spa?")).toMatchObject({ action: "handoff", holdingMessage: "*Bali Escape* is from £1,190 per person. I'll check with the team about the spa." });
    model.groq = [draft("*Bali Escape* is £1,190 per person.", { tripQuote: null })];
    expect(await run("How much is it in June?")).toMatchObject({ action: "reply", text: "*Bali Escape* is £1,190 per person." });
  });
  it("applies the owner's hand-off rules to the calculated value", async () => {
    model.rules = { tripValue: { on: true, over: 3000 }, groupSize: { on: false, min: 8 } };
    model.groq = [draft("Your total is £3,210.")];
    const r = await run();
    expect(r.action === "reply" && r.teamReason).toMatch(/£3,210.*over £3,000/);
  });
  it("leaves a request for a person alone", async () => {
    model.groq = [draft("The team will be in touch.", { intent: "person_request" })];
    const r = await run("Can a person quote me?");
    expect(r.action === "handoff" && r.reason).toMatch(/speak to a person/);
  });
});

describe("when the model leaves the calculator out", () => {
  // Seen with the real model in German: per-person prices, and no quote request at all.
  const german = "Hallo, was kostet die Bali Escape für 2 Erwachsene und ein Kind (6 Jahre) am 14. Juni?";
  const skipped = () => draft("Adults are £1,190 and children £830 per person.", { tripQuote: null });
  it("asks it again, and sends the calculated total", async () => {
    model.groq = [skipped(), draft("Noted.", {}), draft("Your total is £3,210.")];
    const r = await run(german);
    expect(r).toMatchObject({ action: "reply", text: "Your total is £3,210." });
    expect(model.prompts[1]).toContain("you must fill tripQuote");
    expect(r.promptRuns.map((x) => x.guardsTriggered[0])).toEqual(["quote_skipped", "quote_missing", undefined]);
  });
  it("brings in a person if the second try leaves it out too, and logs each call once", async () => {
    // Seen with the real model: "I'm checking with the team", while nothing had told the team.
    model.groq = [skipped(), draft("I'm checking with the team.", { tripQuote: null })];
    const r = await run(german);
    expect(r).toMatchObject({ action: "handoff", guardsTriggered: ["quote_needs_team"] });
    expect(r.promptRuns).toHaveLength(2);
  });
});

describe("a price question finished in a second message", () => {
  // Seen with the real model (2026-12-24): "How much?" then "In May, 2 adults" gave a price without running the calculator.
  const later = () => runAgentPipeline({ agencyId: "a1", customerMessage: "In May, 2 adults", conversationHistory: "Customer: How much is Bali?\nAI: Bali Escape starts at £1,190 per person." });
  const skipped = () => draft("Adults are £1,190 per person.", { tripQuote: null });
  it("runs the calculator and sends the total", async () => {
    const two = { ...ask, childAges: [], travelDate: "May" };
    model.groq = [skipped(), draft("Noted.", { tripQuote: two }), draft("Your total is £2,380.", { tripQuote: two })];
    expect(await later()).toMatchObject({ action: "reply", text: "Your total is £2,380." });
    expect(model.prompts[1]).toContain("still asking about Bali Escape");
  });
  it("keeps a correct first answer when the model leaves it out again", async () => {
    model.groq = [skipped(), skipped()];
    expect(await later()).toMatchObject({ action: "reply", text: "Adults are £1,190 per person." });
  });
});

describe("a deposit question after one trip was discussed", () => {
  // Seen with the real model (2026-12-25): the agency's general deposit, for a trip that states its own.
  it("sends the trip's own deposit, not the general rule", async () => {
    model.groq = [draft("The deposit is £100.", { tripQuote: null })];
    model.claude = [draft("The deposit for Bali Escape is £200 per person.", { tripQuote: null })];
    const r = await runAgentPipeline({ agencyId: "a1", customerMessage: "And the deposit?", conversationHistory: "Customer: How do deposits work?\nAI: The deposit is £100 on most trips.\nCustomer: Tell me about Bali\nAI: Bali Escape is 7 nights." });
    expect(r).toMatchObject({ action: "reply", text: "The deposit for Bali Escape is £200 per person.", guardsTriggered: ["wrong_deposit"] });
    expect(model.prompts[0]).toContain("list no other trip): Bali Escape: £200 per person"); // told before it answers, too
  });
});

describe("when a detail is still missing", () => {
  const noAge = { ...ask, childAges: [], childrenWithoutAge: 1 };
  // Seen with the real model: it listed prices and asked about the airport instead of the child's age.
  const listed = () => draft("Adults are £1,190 per person. Which airport?", { tripQuote: noAge });
  it("goes round again, so the reply asks for it", async () => {
    model.groq = [listed(), draft("How old is the child?", { tripQuote: noAge })];
    expect(await run()).toMatchObject({ action: "reply", text: "How old is the child?" });
    expect(model.prompts[1]).toContain("NO TOTAL YET");
  });
  it("keeps the first answer if the second one is no good, without calling the costlier backup", async () => {
    model.groq = [listed(), draft("That is £9,999.", { tripQuote: noAge })];
    model.claude = [draft("Backup.")];
    expect(await run()).toMatchObject({ action: "reply", text: "Adults are £1,190 per person. Which airport?" });
    expect(model.claude).toHaveLength(1);
  });
});

describe("a travel question the knowledge base does not cover", () => {
  const cruise = (reply: string) => draft(reply, { intent: "other", kbIdsUsed: [], tripQuote: null, leadFields: null });
  it("tells the customer what the team will check, with no dates question, and still hands over", async () => {
    model.groq = [cruise("I'll check with the team whether we offer cruise holidays and get back to you.")];
    const r = await run("Do you offer cruise holidays?");
    expect(r).toMatchObject({ action: "handoff", holdingMessage: "I'll check with the team whether we offer cruise holidays and get back to you.", knowledgeGap: true });
    expect(model.prompts).toHaveLength(1); // no costlier model is asked to redraft it
  });
  it("drops the model's closing dates question, and treats \"I can check with the team\" as a check", async () => {
    model.groq = [cruise("I can check with the team about cruise holidays. Could you let me know the dates and how many people will be traveling?")];
    const r = await run("Do you offer cruise holidays?");
    expect(r).toMatchObject({ action: "handoff", holdingMessage: "I can check with the team about cruise holidays." });
  });
  it("still sends the generic holding message when the draft has some other fault", async () => {
    model.groq = [cruise("Cruises start at £999. I'll check.")];
    const r = await run("Do you offer cruise holidays?");
    expect(r.action === "handoff" && r.holdingMessage).toContain("Someone from our team");
  });
});
