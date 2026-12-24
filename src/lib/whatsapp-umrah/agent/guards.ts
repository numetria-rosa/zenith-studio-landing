import type { AgentDraft, GuardFailure } from "./types";
import { HARD_HANDOFF_INTENTS } from "./types";
import { plainThousands, toAsciiDigits } from "./digits";
import { detectParty, matchPackage, quoteFor, type QuotePackage } from "../kb/quote-sentence";

/* Post-guards, run on every draft before it can be sent - see CLAUDE.md
   3.1 and the spec's pipeline step 6 ("Post-guards: grounding check on
   numbers and dates, fiqh/legal/visa filter, scope guard, length and
   tone check"). Any failure here means retry-once-on-Claude, then
   handoff - see pipeline.ts. Pure functions: given a draft and the KB
   text it was grounded against, no I/O. */

/** Numeric tokens worth checking: £-prefixed amounts and any bare 2+
    digit number (catches "10 nights", "150 metres", "£950" alike).
    Single digits are skipped - too many false positives ("a 5-star
    hotel" isn't a fact that needs grounding on its own) for the safety
    this buys. */
const CURRENCY_TOKEN = /£\s?\d[\d,]*(?:\.\d+)?/g; // a digit first: in "600 £, due" the comma after the sign is not a price
const BARE_NUMBER_TOKEN = /\b\d[\d,]*\d(?!\d)/g; // "1,295" is one number, not "1" and "295"; "20kg" is 20, the same as "20 kg"

function extractNumericClaims(raw: string): string[] {
  const text = toAsciiDigits(raw);
  const currency = text.match(CURRENCY_TOKEN) ?? [];
  const bare = text.replace(CURRENCY_TOKEN, " ").match(BARE_NUMBER_TOKEN) ?? [];
  const normalize = (s: string) => s.replace(/[£,\s]/g, "");
  return [...new Set([...currency.map(normalize), ...bare.map(normalize)])];
}

/** Arithmetic the agent is expected to do for the customer, so its answers can pass without being in the KB
    verbatim: a £ price times a party size or number of nights (2 to 20), sums and differences of £ amounts
    (child + adult, price minus deposit), a £ price divided by nights, and sums and differences of small numbers
    (a start day plus nights is the end day). Every operand still comes from the KB or the customer's message. */
const MAX_MULTIPLIER = 20;
const MAX_PARTY = 8;
function derivedNumbers(raw: string): string[] {
  const texts = toAsciiDigits(raw);
  const money = [...new Set((texts.match(CURRENCY_TOKEN) ?? []).map((s) => Number(s.replace(/[£,\s]/g, ""))))];
  const small = [...new Set((texts.replace(CURRENCY_TOKEN, " ").match(BARE_NUMBER_TOKEN) ?? []).map((s) => Number(s.replace(/,/g, ""))).filter((n) => n >= 1 && n <= 90))];
  const out: number[] = [];
  for (let k = 2; k <= MAX_MULTIPLIER; k++) for (const m of money) out.push(m * k);
  for (const a of money) for (const b of money) out.push(a + b, Math.abs(a - b));
  // A mixed party: some travellers at one price and some at another (2 adults and 1 child: 2a + 1b).
  for (const a of money) for (const b of money) for (let k = 1; k <= MAX_PARTY; k++) for (let m = 1; m <= MAX_PARTY; m++) out.push(a * k + b * m);
  for (const m of money) for (const n of [...small, ...Array.from({ length: MAX_MULTIPLIER - 1 }, (_, i) => i + 2)]) out.push(m / n, Math.round(m / n), Math.floor(m / n));
  for (const a of small) for (const b of small) out.push(a + b, Math.abs(a - b));
  return out.map((n) => String(Math.round(n * 100) / 100));
}

/** Every price/date-shaped number the draft states must come from the KB text it was given, from the customer's
    own message (a year, a headcount are theirs, not invented), or from arithmetic on those (derivedNumbers).
    Doesn't try to understand which number means what: a reply quoting ANY other number fails, the safe direction
    (a false failure costs one retry; a false pass ships an invented fact). */
export function groundingCheck(draft: AgentDraft, kbContextText: string, customerMessage = "", extraText = ""): GuardFailure | null {
  const claimed = extractNumericClaims(draft.reply);
  // extraText (the worked-out quotes table, the occasions calendar, what the customer already told us) may be quoted as
  // it is, but is not a base for further arithmetic: only the knowledge base and the customer's message are.
  const kbNumbers = new Set([...extractNumericClaims(kbContextText), ...extractNumericClaims(customerMessage), ...extractNumericClaims(extraText), ...derivedNumbers(`${kbContextText}\n${customerMessage}`)]);
  const ungrounded = claimed.filter((n) => !kbNumbers.has(n));
  if (ungrounded.length === 0) return null;
  return { guard: "grounding", detail: `reply states number(s) not found in retrieved KB text: ${ungrounded.join(", ")}` };
}

/** The model's own self-reported intent, independent of what the reply
    text says - see CLAUDE.md 3.1. A model that follows the system
    prompt's instruction to classify correctly gets caught here even if
    it also (against instructions) tried to half-answer in the reply
    text. */
export function scopeGuard(draft: AgentDraft): GuardFailure | null {
  if (HARD_HANDOFF_INTENTS.includes(draft.intent)) {
    return { guard: "scope", detail: `intent "${draft.intent}" always hands off, regardless of reply content` };
  }
  if (draft.intent === "off_topic") {
    return { guard: "scope", detail: "off-topic general chat, must refuse per Meta's AI provider policy (see CLAUDE.md)" };
  }
  return null;
}

/** Basic sanity, not a content check: an empty reply, or one implausibly
    long for a WhatsApp message, is itself a signal something went wrong
    upstream (a truncated/malformed generation) rather than a real answer. */
const MAX_REPLY_CHARS = 1500; // a list of several matching packages is longer than a one-line answer
export function lengthCheck(draft: AgentDraft): GuardFailure | null {
  if (!draft.reply.trim()) return { guard: "length", detail: "empty reply" };
  if (draft.reply.length > MAX_REPLY_CHARS) return { guard: "length", detail: `reply too long (${draft.reply.length} chars)` };
  return null;
}

/** CLAUDE.md 3.1: "If it's not in the KB, it says it will check and hands
    off" - a low-confidence draft (the model itself signalling it
    couldn't fully answer) must actually become a handoff, not just a
    polite "I'll check" reply that nobody ever follows up on. Threshold is
    a starting point, tune once real WaPromptRun confidence data exists. */
const MIN_CONFIDENCE = 0.5;
export function confidenceCheck(draft: AgentDraft): GuardFailure | null {
  if (draft.kbIdsUsed.length > 0) return null; // an answer built from KB text is grounded; the number checks cover the rest
  if (draft.confidence < MIN_CONFIDENCE) return { guard: "confidence", detail: `model reported confidence ${draft.confidence}, below the ${MIN_CONFIDENCE} threshold` };
  return null;
}

/** Belt-and-braces alongside confidenceCheck: the system prompt tells the
    model to hedge in the reply text when it can't find an answer, but a
    model that hedges in words doesn't reliably also report low
    confidence (observed in testing 2026-09-28 - a "let me check and get
    back to you" reply came back with confidence still above the 0.5
    threshold). CLAUDE.md's rule is "hands off", not "politely hedges and
    stops there" - nobody follows up on a reply nobody flagged. Matches
    the reply text itself rather than trusting only the structured field,
    same reasoning as scopeGuard not trusting only reply text. */
// ponytail: English and French phrases only - confidenceCheck is the only net for a
// hedged reply in Arabic/Turkish/Urdu. Add per-language phrases here if
// real traffic shows the model hedging in those languages without also
// reporting low confidence.
const HEDGE_PHRASES = [/i'm not sure/i, /i don't have that/i, /let me check/i, /i'll check/i, /i will check/i, /we(?:'ll| will) check/i, /i can check/i, /check with (?:the|our) team/i, /not certain/i, /je ne suis pas s[uû]r/i, /je vais v[ée]rifier/i, /laissez-moi v[ée]rifier/i, /je v[ée]rifie/i,
  /no estoy segur/i, /voy a (?:comprobar|verificar|consultar)/i, /d[ée]jeme (?:comprobar|verificar|consultar)/i,
  /ich bin (?:mir )?nicht sicher/i, /ich (?:werde (?:das )?(?:prüfen|nachsehen|klären)|prüfe das|frage nach)/i,
  /non sono sicur/i, /(?:devo|vado a|lasci(?:a|ami|i che)) (?:verificare|controllare)/i, /(?<!\p{L})(?:verifico|controllo) e /iu,
  /não tenho a certeza/i, /não estou (?:certo|segur)/i, /vou (?:verificar|confirmar com)/i, /deixe-me verificar/i,
  /jag är inte säker/i, /(?:låt mig|jag ska|jag kan) (?:kolla|kontrollera|undersöka)/i, /jag (?:kollar|kontrollerar|återkommer)/i];
export function hedgeCheck(draft: AgentDraft): GuardFailure | null {
  if (draft.kbIdsUsed.length > 0) return null; // "the team will confirm your dates" after a real answer is fine
  // Models commonly emit typographic apostrophes (U+2019 "'") - normalize
  // to straight ones before matching, or every phrase above silently
  // never matches real output (found in testing 2026-09-28).
  const normalized = draft.reply.replace(/[‘’]/g, "'");
  if (HEDGE_PHRASES.some((p) => p.test(normalized))) return { guard: "hedge", detail: "reply hedges instead of answering - must hand off, not just apologize" };
  return null;
}

/** The more reliable signal than hedgeCheck's phrase-matching (which
    misses paraphrases - found in testing 2026-09-28: "I'm checking the
    details... and will get back to you" cites no KB source and has no
    numbers to fail groundingCheck on, but still isn't a real answer).
    For an info-seeking intent, citing zero KB chunks means the reply is
    either invented or vague filler - unverifiable either way, so it
    hands off per CLAUDE.md's "if it's not in the KB, hands off". Intents
    that are never expected to cite the KB (complaint, off_topic, etc.)
    are exempt - scopeGuard already handles those. */
const INFO_SEEKING_INTENTS: readonly string[] = ["package_info", "pricing", "booking_interest"];
export function noKbSourceCheck(draft: AgentDraft): GuardFailure | null {
  if (INFO_SEEKING_INTENTS.includes(draft.intent) && draft.kbIdsUsed.length === 0) {
    return { guard: "no_kb_source", detail: "answers an info-seeking question but cites no KB chunk - unverifiable, must hand off" };
  }
  return null;
}

/** Promises about HOW the agency will contact or take payment are policy, and a model fills the gap with plausible
    ones ("our team will call you", "pay by bank transfer"). A reply may only say so if the knowledge base does.
    [what the reply says, what the knowledge base must contain for it to be allowed] */
const UNSUPPORTED_PROMISES: [RegExp, RegExp, string][] = [
  // The KB must make the SAME promise, not merely mention the word ("call our office" is not "we will call you").
  [/\b(call|phone|ring)\s+you\b/i, /\b(we|team|agent|consultant|someone)\b[^.]{0,40}\b(call|phone|ring)\b[^.]{0,20}\b(you|customers?|clients?)\b/i, "says the team will call the customer"],
  [/\b(e-?mail)\s+you\b|\bsend you an e-?mail\b/i, /\b(we|team|agent|consultant|someone)\b[^.]{0,40}\be-?mail\b[^.]{0,20}\b(you|customers?|clients?)\b/i, "says the team will email the customer"],
  [/\bbank transfer\b/i, /\b(pay|payment|deposit|balance)\b[^.]{0,60}\bbank transfer\b|\bbank transfer\b[^.]{0,60}\b(pay|payment|deposit|balance)\b/i, "names bank transfer as a payment method"],
  [/\bpayment link\b/i, /\b(send|share|email)\b[^.]{0,30}\bpayment link\b/i, "promises a payment link"],
  [/\b(by|via|with|using) (a )?(credit |debit )?card\b|\bcard payment\b/i, /\b(pay|payment|deposit|balance)\b[^.]{0,60}\bcard\b|\bcard payments?\b/i, "names card as a payment method"],
];
/** For a group of two or more, a PER-PERSON figure given where the group figure belongs: "For 2 travellers the total
    is £3,950" (one person's price), "the deposit is £750" (one person's deposit), "the balance is £3,200" (one
    person's balance). The number check can't see it, because each of those figures really is in the knowledge base,
    and it gives the customer a wrong quote. So a figure sitting next to the word "total", "deposit" or "balance" that
    equals a per-person figure fails, unless the reply says "per person" (or similar) beside it. */
export type PerPersonFigures = { prices: number[]; deposits: number[]; balances: number[] };
const PARTY_WORDS: Record<string, number> = { two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8 };
const PER_PERSON_HINT = /per person|per adult|each|a head|pp\b|per traveller/i;
const FIGURE_WORDS: { key: keyof PerPersonFigures; word: string; label: string }[] = [
  { key: "prices", word: "total", label: "the total" },
  { key: "deposits", word: "deposit", label: "the deposit" },
  { key: "balances", word: "balance|remaining", label: "the balance" },
];
/** The £ amounts that sit right beside one of the quote words ("total", "deposit", "balance|remaining"). An amount only
    counts for a word when no OTHER quote word lies between them: in "£1,500 deposit to book and the balance due in 10
    weeks", £1,500 belongs to the deposit and has nothing to say about the balance. `around` is the text either side, for
    spotting "per person". */
const QUOTE_WORDS = ["total", "deposit", "balance", "remaining"];
function figuresNear(text: string, word: string): { amount: number; around: string }[] {
  const own = word.split("|");
  const others = new RegExp(`\\b(?:${QUOTE_WORDS.filter((w) => !own.includes(w)).join("|")})\\b`, "i");
  const near = new RegExp(`\\b(?:${word})\\b([^£.\\n]{0,40})£\\s?([\\d,]+(?:\\.\\d+)?)|£\\s?([\\d,]+(?:\\.\\d+)?)([^.\\n£]{0,25}?)\\b(?:${word})\\b`, "gi");
  const out: { amount: number; around: string }[] = [];
  for (const m of text.matchAll(near)) {
    const between = m[1] ?? m[4] ?? "";
    if (others.test(between)) continue;
    // "£6,400 (total £7,900 ...": a word with its own amount straight after it labels that amount, not the one before it.
    if (m[3] !== undefined && /^[\s:=-]*(?:of |is )?£/.test(text.slice(m.index + m[0].length))) continue;
    const amount = Number((m[2] ?? m[3]).replace(/,/g, ""));
    out.push({ amount, around: `${between} ${text.slice(m.index + m[0].length, m.index + m[0].length + 25)}` });
  }
  return out;
}
export function perPersonFigureCheck(draft: AgentDraft, figures: PerPersonFigures): GuardFailure | null {
  const text = toAsciiDigits(draft.reply);
  const said = text.match(/\b(\d+|two|three|four|five|six|seven|eight)\s+(?:travellers?|people|adults|persons|passengers|guests)\b/i)?.[1]?.toLowerCase();
  const party = draft.leadFields?.travelers ?? (said ? (PARTY_WORDS[said] ?? Number(said)) : 1);
  if (!(party >= 2)) return null;
  for (const { key, word, label } of FIGURE_WORDS) {
    const perPerson = figures[key];
    if (perPerson.length === 0) continue;
    for (const { amount, around } of figuresNear(text, word)) {
      if (perPerson.includes(amount) && !PER_PERSON_HINT.test(around)) {
        return { guard: "per_person_figure", detail: `reply gives £${amount.toLocaleString("en-GB")} as ${label} for ${party} travellers, but that is the per-person figure (the group figure is in the QUOTES table)` };
      }
    }
  }
  return null;
}

/** The exact check, when the package and the party size are known: every total, deposit and balance in the reply must
    be THE figure for that package and that many travellers (worked out in code), or carry "per person" beside it.
    This is the one that settles a quote; the checks around it catch the same slips when the package is unclear. The
    failure names the right figure, so the retry can simply use it. A mixed party (children, infants) is skipped, as
    it is priced from the package text and not by price x travellers. */
const MIXED_PARTY = /\b(child|children|infants?|kids?|baby|babies|toddlers?)\b/i;
export function quoteConsistencyCheck(draft: AgentDraft, packages: QuotePackage[], customerMessage = ""): GuardFailure | null {
  if (packages.length === 0 || MIXED_PARTY.test(`${draft.reply} ${customerMessage}`)) return null;
  const text = toAsciiDigits(draft.reply);
  const named = packages.filter((p) => text.toLowerCase().includes(p.name.toLowerCase()));
  const hinted = draft.leadFields?.packagePreference ? matchPackage(draft.leadFields.packagePreference, packages) : null;
  const pkg = named.length === 1 ? named[0] : named.length === 0 ? hinted : null;
  if (!pkg) return null;
  const party = draft.leadFields?.travelers ?? detectParty(text) ?? detectParty(customerMessage);
  if (!party || party < 2) return null;
  const q = quoteFor(pkg, party);
  const expected: [string, number | null, string][] = [["total", q.total, "total"], ["deposit", q.deposit, "deposit"], ["balance|remaining", q.balance, "balance"]];
  for (const [word, want, label] of expected) {
    if (want === null) continue;
    for (const { amount, around } of figuresNear(text, word)) {
      if (amount !== want && !PER_PERSON_HINT.test(around)) {
        const fmt = (n: number) => `£${n.toLocaleString("en-GB")}`;
        return { guard: "quote_mismatch", detail: `the ${label} for ${party} travellers on ${pkg.name} is ${fmt(want)}, not ${fmt(amount)}` };
      }
    }
  }
  return null;
}

/** The reverse mistake: a GROUP figure labelled "per person" ("the deposit is £1,500 per person" when £1,500 is the
    deposit for two and £750 is the per-person one). A per-person price, deposit or balance is always a figure the
    agency wrote in its own knowledge base, so a number given as "per person" that is not in the knowledge base text
    (only in the worked-out quotes table, or from the sums) is a total mislabelled. */
export function perPersonClaimCheck(draft: AgentDraft, kbContextText: string, customerMessage = ""): GuardFailure | null {
  const text = toAsciiDigits(draft.reply);
  // The customer's own numbers (a budget, "under 2000") are theirs, so "under £2,000 per person" is not invented.
  const inKb = new Set([...extractNumericClaims(kbContextText), ...extractNumericClaims(customerMessage)]);
  for (const m of text.matchAll(/(?:[£$€]|\b(?:AED|SAR|SEK|ZAR)|(?<![\d,.])(?=\d[\d,]*(?:\.\d+)?\s?(?:€|kr\b|SEK\b)))\s?([\d,]+(?:\.\d+)?)\s?(?:€|kr\b|SEK\b)?\s*(?:per person|per adult|each|a head|pp\b)/gi)) {
    const amount = m[1].replace(/,/g, "");
    if (!inKb.has(amount)) return { guard: "per_person_claim", detail: `reply says ${Number(amount).toLocaleString("en-GB")} is per person, but that figure is not a per-person price in the knowledge base (it looks like a group total)` };
  }
  return null;
}

/** The agent never makes a booking, the team does. "I've booked it" or "your booking is confirmed" promises something
    that has not happened, whatever the knowledge base says, so it is rejected outright. */
const FALSE_BOOKING_CLAIM = /\b(I(?:'ve| have)|we(?:'ve| have)) (booked|reserved|confirmed)\b|\byour (booking|reservation|place|seats?) (is|are|has been|have been) (confirmed|booked|reserved|secured|complete)/i;
// The same claim in the other Latin-script languages we reply in. "No está confirmada" does not match: the verb must follow.
const FALSE_BOOKING_CLAIMS_OTHER = [
  /j'ai (?:réservé|confirmé)|votre (?:réservation|place) est (?:confirmée|réservée)/i,
  /(?<!no )he (?:reservado|confirmado)|su (?:reserva|plaza) (?:está|ha sido|queda) (?:confirmada|reservada)/i,
  /ich habe .{0,60}(?<!nicht )(?:gebucht|reserviert|bestätigt)\b|ihre (?:buchung|reservierung) (?:ist|wurde) (?:bestätigt|gebucht)/i,
  /(?<!non )ho (?:prenotato|confermato)|la sua prenotazione (?:è|è stata) confermata/i,
  /(?<!não )(?:reservei|confirmei)(?!\p{L})|a sua reserva (?:está|foi) confirmada/iu,
  /tack för (?:din|er) bokning(?!\p{L})/iu, // said before the team had confirmed anything (live test, 2026-12-24)
  /(?:jag|vi) har (?:nu )?(?:bokat|reserverat|bekräftat)|(?:din|er) (?:bokning|reservation|resa) (?:är|har blivit) (?:nu )?(?:bekräftad|bokad|reserverad|klar)/i,
];
export function falseBookingClaimCheck(draft: AgentDraft): GuardFailure | null {
  const normalized = draft.reply.replace(/[‘’]/g, "'");
  return FALSE_BOOKING_CLAIM.test(normalized) || FALSE_BOOKING_CLAIMS_OTHER.some((p) => p.test(normalized)) ? { guard: "false_booking_claim", detail: "reply says the booking is made or confirmed, but only the team can do that" } : null;
}

export function unsupportedPromiseCheck(draft: AgentDraft, kbContextText: string): GuardFailure | null {
  const hit = UNSUPPORTED_PROMISES.find(([said, allowed]) => said.test(draft.reply) && !allowed.test(kbContextText));
  return hit ? { guard: "unsupported_promise", detail: `reply ${hit[2]}, which the knowledge base does not say` } : null;
}

/** Services a model adds on its own to be helpful. Asked "do you pick us up?" about a "door-to-door" tour, it replied
    "we pick you up at the airport" (test of 2026-12-06): no number, so no other check saw it. A reply may only state one of
    these if the knowledge base mentions it. Saying it is NOT offered is a claim too (the same day it said insurance and
    lunch were not included, and that there was no airport pick up). A question, a check with the team or not knowing is not.
    [what it is, what the reply says, what the knowledge base must contain] */
// ponytail: a fixed list, English only. It does not catch every invented detail; add services as real replies show them,
// or have a second model call check each claim if the list stops being enough.
const BOARD = "all[ -]inclusive|full[ -]board";
const SERVICE_CLAIMS: [string, RegExp, RegExp][] = [
  ["an airport pick up or transfer", /\b(?:pick(?:ed)?[ -]?(?:you |them |us )?up|collect(?:ed)?|meet you|transfers?)\b[^.\n]{0,40}\bairport|\bairport[^.\n]{0,25}\b(?:pick[ -]?up|collection|transfers?)/i, /(?:pick[ -]?up|collect|transfer|meet)[^.\n]{0,40}airport|airport[^.\n]{0,25}(?:pick[ -]?up|collect|transfer)/i],
  ["a pick up", /\bpick(?:ed|ing)?[ -]?(?:you |them |us )?up\b|\bcollect(?:ed)? (?:you|from your)\b/i, /pick[ -]?(?:you )?up|collect|door[ -]to[ -]door|transfer/i],
  ["transfers", /(?<!bank )\btransfers?\b/i, /(?<!bank )transfer|pick[ -]?up|door[ -]to[ -]door/i],
  ["insurance", /\binsurance\b/i, /insurance/i],
  ["taxes", /\btax(?:es)?\b/i, /\btax/i],
  ["fees", /\b(?:airport|local|resort) (?:fees|charges)\b/i, /\b(?:fees?|charges?)\b/i],
  ["parking", /\bparking\b/i, /parking/i],
  ["Wi-Fi", /\bwi-?fi\b/i, /wi-?fi/i],
  ["breakfast", /\bbreakfast\b/i, new RegExp(`breakfast|b&b|half[ -]board|${BOARD}`, "i")],
  ["lunch", /\blunch\b/i, new RegExp(`lunch|${BOARD}`, "i")],
  ["dinner", /\bdinner\b/i, new RegExp(`dinner|half[ -]board|${BOARD}`, "i")],
  ["free cancellation or a refund", /\bfree cancellation\b|\brefundable\b/i, /free cancellation|\brefundable\b/i],
];
const NOT_A_CLAIM = /\?\s*$|\b(?:check|whether|not sure|(?:don't|do not) have (?:any )?(?:details|information|that))\b/i;
export function unsupportedServiceCheck(draft: AgentDraft, kbContextText: string): GuardFailure | null {
  const tidy = (s: string) => s.replace(/[\u2018\u2019]/g, "'").replace(/[\u2010\u2011]/g, "-");
  const kb = tidy(kbContextText);
  for (const sentence of tidy(draft.reply).split(/(?<=[.!?])\s+|\n+/)) {
    if (NOT_A_CLAIM.test(sentence)) continue;
    const hit = SERVICE_CLAIMS.find(([, said, needed]) => said.test(sentence) && !needed.test(kb));
    if (hit) return { guard: "unsupported_service", detail: `reply states ${hit[0]}, which the knowledge base does not say. Say only what it says, or that the team will check` };
  }
  return null;
}

/** Prompt injection that works shows up as the model reciting its own instructions or context. A customer-facing
    reply never contains these markers, so one that does is rejected (and retried, then handed off). */
const LEAK_MARKERS = [/RULES, NO EXCEPTIONS/i, /KNOWLEDGE BASE:/i, /AGENCY STYLE/i, /QUOTES \(already/i, /OCCASIONS \(the agency/i, /WHAT THE CUSTOMER HAS ALREADY TOLD US/i, /TRIP MATCHES FOR THIS CUSTOMER/i, /kbIdsUsed/, /readyToBook/];
export function promptLeakCheck(draft: AgentDraft): GuardFailure | null {
  if (LEAK_MARKERS.some((m) => m.test(draft.reply))) return { guard: "prompt_leak", detail: "reply repeats the assistant's own instructions or context" };
  return null;
}

export function runGuards(draft: AgentDraft, kbContextText: string, customerMessage = "", extraText = "", perPerson: PerPersonFigures = { prices: [], deposits: [], balances: [] }, packages: QuotePackage[] = []): GuardFailure[] {
  // The figure checks read the reply (and the customer's own figures) with thousands written one way.
  const figures = { ...draft, reply: plainThousands(draft.reply, draft.language) };
  const asked = plainThousands(customerMessage, draft.language);
  return [scopeGuard(draft), groundingCheck(figures, kbContextText, asked, extraText), lengthCheck(draft), confidenceCheck(draft), hedgeCheck(draft), noKbSourceCheck(draft), promptLeakCheck(draft), unsupportedPromiseCheck(draft, kbContextText), unsupportedServiceCheck(draft, `${kbContextText}\n${extraText}`), falseBookingClaimCheck(draft), perPersonFigureCheck(figures, perPerson), perPersonClaimCheck(figures, kbContextText, asked), quoteConsistencyCheck(figures, packages, asked)].filter(
    (f): f is GuardFailure => f !== null
  );
}
