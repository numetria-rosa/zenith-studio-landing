/* The Settings page's data: what one save carries, how it is checked, and how office hours read. Pure. */

import type { BusinessHours } from "@/lib/whatsapp-umrah/hours";
import { isKnownTimezone } from "@/lib/whatsapp-umrah/timezone";
import { LANGUAGES, type Language } from "@/lib/whatsapp-umrah/agent/types";
import { cleanRules, type HandoffRules } from "./agent-rules";
import { clean, cleanBool, isRecord } from "./kb/clean";

export const DAYS = [["mon", "Mon"], ["tue", "Tue"], ["wed", "Wed"], ["thu", "Thu"], ["fri", "Fri"], ["sat", "Sat"], ["sun", "Sun"]] as const;
export type DayKey = (typeof DAYS)[number][0];
export type Days = Record<DayKey, { on: boolean; open: string; close: string }>;

export const RETENTION_CHOICES = [3, 6, 12, 24, 36] as const;

export type SettingsState = {
  agencyName: string;
  tone: "WARM" | "FORMAL";
  signOff: boolean;
  languages: Language[];
  open247: boolean;
  days: Days;
  timezone: string;
  awayMessage: string;
  rules: HandoffRules;
  recipients: string[];
  roundRobin: boolean;
  retentionMonths: number;
  /** The agency's own lower monthly limit, as typed; "" means the plan's full allowance. */
  replyLimit: string;
};

export function daysFrom(hours: BusinessHours | null): Days {
  return Object.fromEntries(DAYS.map(([k]) => [k, { on: !!hours?.[k], open: hours?.[k]?.open ?? "09:00", close: hours?.[k]?.close ?? "18:00" }])) as Days;
}

export function hoursFrom(days: Days): BusinessHours | null {
  const out: BusinessHours = {};
  for (const [k] of DAYS) if (days[k].on) out[k] = { open: days[k].open, close: days[k].close };
  return Object.keys(out).length ? out : null;
}

/** "Mon–Fri 09:00–18:00, Sat 10:00–14:00", joining days in a row that keep the same times. */
export function hoursSummary(days: Days): string {
  const runs: { from: string; to: string; times: string; last: number }[] = [];
  DAYS.forEach(([k, label], i) => {
    if (!days[k].on) return;
    const times = `${days[k].open}–${days[k].close}`;
    const run = runs[runs.length - 1];
    if (run && run.times === times && run.last === i - 1) {
      run.to = label;
      run.last = i;
    } else runs.push({ from: label, to: label, times, last: i });
  });
  return runs.length ? runs.map((r) => `${r.from === r.to ? r.from : `${r.from}–${r.to}`} ${r.times}`).join(", ") : "Not set";
}

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

export type Checked = { ok: true; value: SettingsState } | { ok: false; error: string };

/** Everything in a save is checked here: the browser is not trusted with any of it. */
export function checkSettings(input: unknown, memberIds: string[]): Checked {
  const r = isRecord(input) ? input : {};
  // One short line: the name goes into replies, emails and the agent's instructions.
  const agencyName = clean(r.agencyName, 200).replace(/\s+/g, " ").trim();
  if (agencyName.length < 2 || agencyName.length > 80) return { ok: false, error: "Your agency name needs 2 to 80 characters." };

  const languages = LANGUAGES.filter((l) => Array.isArray(r.languages) && r.languages.includes(l));
  if (languages.length === 0) return { ok: false, error: "Tick at least one language." };

  const rawDays = isRecord(r.days) ? r.days : {};
  const days = daysFrom(null);
  for (const [k, label] of DAYS) {
    const d = isRecord(rawDays[k]) ? (rawDays[k] as Record<string, unknown>) : {};
    const on = cleanBool(d.on);
    const open = typeof d.open === "string" && TIME.test(d.open) ? d.open : null;
    const close = typeof d.close === "string" && TIME.test(d.close) ? d.close : null;
    if (on && (!open || !close || close <= open)) return { ok: false, error: `Check ${label}'s office hours: closing time must be after opening time.` };
    days[k] = { on, open: open ?? "09:00", close: close ?? "18:00" };
  }
  const open247 = r.open247 !== false;
  if (!open247 && !hoursFrom(days)) return { ok: false, error: "Set your office hours before switching off Open 24/7." };

  const timezone = typeof r.timezone === "string" && isKnownTimezone(r.timezone) ? r.timezone : null;
  if (!timezone) return { ok: false, error: "Choose a time zone." };

  const limit = clean(r.replyLimit, 12).replace(/[,\s]/g, "");
  if (limit && !/^[1-9]\d{0,6}$/.test(limit)) return { ok: false, error: "Your own reply limit must be a whole number, or empty." };

  const retention = Number(r.retentionMonths);
  if (!Number.isInteger(retention) || retention < 1 || retention > 120) return { ok: false, error: "Choose how long to keep inactive customers." };

  const rules = isRecord(r.rules) ? r.rules : {};
  for (const [key, field, label] of [["tripValue", "over", "trip value"], ["groupSize", "min", "group size"]] as const) {
    const rule = isRecord(rules[key]) ? (rules[key] as Record<string, unknown>) : {};
    const cleaned = cleanRules(rules)[key] as Record<string, unknown>;
    if (rule.on === true && cleaned[field] !== Number(rule[field])) return { ok: false, error: `Enter a sensible ${label} for the hand-off rule.` };
  }

  return {
    ok: true,
    value: {
      agencyName,
      tone: r.tone === "FORMAL" ? "FORMAL" : "WARM",
      signOff: cleanBool(r.signOff),
      languages,
      open247,
      days,
      timezone,
      awayMessage: clean(r.awayMessage, 300),
      rules: cleanRules(rules),
      recipients: Array.isArray(r.recipients) ? [...new Set(r.recipients.filter((x): x is string => typeof x === "string" && memberIds.includes(x)))] : [],
      roundRobin: cleanBool(r.roundRobin),
      retentionMonths: retention,
      replyLimit: limit,
    },
  };
}

/** A teammate's own WhatsApp number, with its country code, digits only. */
export function cleanAlertPhone(input: string): string | null {
  const digits = input.replace(/[\s().+-]/g, "").replace(/^00/, "");
  return /^[1-9]\d{7,14}$/.test(digits) ? digits : null;
}

export const cleanEmail = (input: string): string | null => {
  const e = input.trim().toLowerCase();
  return e.length <= 200 && /^[^\s@<>,;]+@[^\s@<>,;]+\.[^\s@<>,;]{2,}$/.test(e) ? e : null;
};
