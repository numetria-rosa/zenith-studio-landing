/* The Zeen travel sales pipeline: the stages, the one flag each lead card shows, and the board's totals. Pure functions;
   "today" is always judged in the agency's own timezone. */

import { parseDay } from "./kb/trip";

export const STAGES = ["NEW", "QUALIFIED", "QUOTE_SENT", "DEPOSIT_PAID", "BOOKED", "LOST"] as const;
export type Stage = (typeof STAGES)[number];
/** The five columns of the board. Lost is kept out of it, behind a link. */
export const BOARD_STAGES = ["NEW", "QUALIFIED", "QUOTE_SENT", "DEPOSIT_PAID", "BOOKED"] as const;
export const OPEN_STAGES: Stage[] = ["NEW", "QUALIFIED", "QUOTE_SENT", "DEPOSIT_PAID"];

export const STAGE_META: Record<Stage, { label: string; color: string }> = {
  NEW: { label: "New", color: "#5CC8FF" },
  QUALIFIED: { label: "Qualified", color: "#C7B0FF" },
  QUOTE_SENT: { label: "Quote sent", color: "#FFD27A" },
  DEPOSIT_PAID: { label: "Deposit paid", color: "#3DDC97" },
  BOOKED: { label: "Booked", color: "#7FF0BD" },
  LOST: { label: "Lost", color: "#7D8392" },
};

export const isStage = (v: unknown): v is Stage => typeof v === "string" && (STAGES as readonly string[]).includes(v);

/** What the agent learned moves a brand-new lead to Qualified. It never moves a lead backwards or past a stage a person set. */
export function stageAfterAgent(current: Stage, agentStatus: string): Stage {
  return current === "NEW" && (agentStatus === "QUALIFIED" || agentStatus === "HOT") ? "QUALIFIED" : current;
}

/** "2027-03-10" in the agency's timezone. */
export const dayKey = (d: Date, timeZone: string) => d.toLocaleDateString("en-CA", { timeZone });
export const clockTime = (d: Date, timeZone: string) => d.toLocaleTimeString("en-GB", { timeZone, hour: "2-digit", minute: "2-digit", hour12: false });
export const dayMonth = (d: Date, timeZone: string) => d.toLocaleDateString("en-GB", { timeZone, day: "numeric", month: "short" });

const DAY = 86_400_000;

/** The first day named in a travel-dates text ("14-21 Jun", "14 Jun 2027"). Without a year it is the next time that day comes round. */
export function travelStart(text: string | null | undefined, now = new Date()): Date | null {
  const t = (text ?? "").trim();
  if (!t) return null;
  const full = parseDay(t);
  if (full) return full;
  const m = t.match(/(\d{1,2})(?:\s*[–-]\s*\d{1,2})?\s+([A-Za-z]{3,9})\.?(?:\s+(\d{4}))?/);
  if (!m) return null;
  const year = m[3] ? Number(m[3]) : now.getUTCFullYear();
  const d = parseDay(`${m[1]} ${m[2]} ${year}`);
  if (!d) return null;
  if (!m[3] && d.getTime() < now.getTime() - DAY) return parseDay(`${m[1]} ${m[2]} ${year + 1}`);
  return d;
}

export type FlagKind = "expired" | "expires" | "follow_overdue" | "follow_today" | "follow" | "needs_you" | "quiet" | "departs" | "qualifying";
export type LeadFlag = { kind: FlagKind; text: string; color: string };

export type FlagInput = {
  stage: Stage;
  followUpAt: Date | null;
  quoteExpiresAt: Date | null;
  quoteSentAt: Date | null;
  lastCustomerMessageAt: Date | null;
  /** The chat is waiting for a person to reply. */
  waiting: boolean;
  /** Zeen is still handling the chat. */
  withZeen: boolean;
  travelDates: string | null;
};

export const QUIET_DAYS = 2;

/** The single most urgent thing about a lead, or null. */
export function leadFlag(l: FlagInput, timeZone: string, now = new Date()): LeadFlag | null {
  if (l.stage === "LOST") return null;
  const today = dayKey(now, timeZone);
  if (l.stage === "QUOTE_SENT" && l.quoteExpiresAt) {
    const day = dayKey(l.quoteExpiresAt, timeZone);
    if (day === today) return { kind: "expires", text: "Expires today", color: "#FF9BB0" };
    if (day < today) return { kind: "expired", text: "Quote expired", color: "#FF9BB0" };
  }
  if (l.waiting) return { kind: "needs_you", text: "Needs you", color: "#FFD27A" };
  if (l.followUpAt && l.stage !== "BOOKED") {
    const day = dayKey(l.followUpAt, timeZone);
    if (day < today) return { kind: "follow_overdue", text: "Follow up overdue", color: "#FF9BB0" };
    if (day === today) return { kind: "follow_today", text: `Follow up ${clockTime(l.followUpAt, timeZone)}`, color: "#FFD27A" };
    return { kind: "follow", text: `Follow up ${dayMonth(l.followUpAt, timeZone)}`, color: "#5CC8FF" };
  }
  if (l.stage === "QUOTE_SENT") {
    const since = Math.max(l.quoteSentAt?.getTime() ?? 0, l.lastCustomerMessageAt?.getTime() ?? 0);
    const days = since ? Math.floor((now.getTime() - since) / DAY) : 0;
    if (days >= QUIET_DAYS) return { kind: "quiet", text: `Quiet ${days} days`, color: "#A9AEBA" };
  }
  if (l.stage === "BOOKED") {
    const start = travelStart(l.travelDates, now);
    const days = start ? Math.ceil((start.getTime() - now.getTime()) / DAY) : -1;
    if (days >= 0 && days <= 90) return { kind: "departs", text: days === 0 ? "Departs today" : `Departs in ${days} day${days === 1 ? "" : "s"}`, color: "#3DDC97" };
  }
  if (l.stage === "NEW" && l.withZeen) return { kind: "qualifying", text: "Zeen qualifying", color: "#5CC8FF" };
  return null;
}

export const sumValue = (leads: { value: number | null }[]) => leads.reduce((n, l) => n + (l.value ?? 0), 0);

/** "£48.2k" for big totals, "£9,600" otherwise. */
export function shortMoney(amount: number, symbol: string): string {
  return amount >= 10_000 ? `${symbol}${(Math.round(amount / 100) / 10).toLocaleString("en-GB")}k` : `${symbol}${amount.toLocaleString("en-GB")}`;
}
