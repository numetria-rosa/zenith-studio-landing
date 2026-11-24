/* Small helpers that make sure what a browser sent has the shape the knowledge base expects. */

export const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** Single-line text, whitespace collapsed, capped. */
export const clean = (v: unknown, max: number): string => (typeof v === "string" ? v.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "").replace(/[ \t]+/g, " ").trim().slice(0, max) : "");

/** Text that may keep its line breaks (answers, notes). */
export const cleanLong = (v: unknown, max: number): string => (typeof v === "string" ? v.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "").replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim().slice(0, max) : "");

export const cleanBool = (v: unknown): boolean => v === true;

export const cleanNum = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : typeof v === "string" && v.trim() !== "" && Number.isFinite(Number(v)) ? Number(v) : null);

export const clampList = (n: number | null, min: number, max: number): number | null => (n === null ? null : Math.min(max, Math.max(min, Math.round(n))));

/** A list of distinct non-empty texts. */
export const cleanList = (v: unknown, maxItems: number, maxLen: number): string[] => (Array.isArray(v) ? [...new Set(v.map((x) => clean(x, maxLen)).filter(Boolean))].slice(0, maxItems) : []);

/** One of a fixed set, else the fallback. */
export function cleanOne<T extends string>(v: unknown, allowed: readonly T[], fallback: T): T {
  return typeof v === "string" && (allowed as readonly string[]).includes(v) ? (v as T) : fallback;
}
