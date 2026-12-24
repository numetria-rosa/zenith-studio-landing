/* Pure helpers behind the Zeen travel building blocks, kept free of React so they are unit tested. */

export const cx = (...parts: (string | false | null | undefined)[]) => parts.filter(Boolean).join(" ");

/** The Pill and chip tints in the design: the colour at 10% for the fill and 33% for the border (hex alpha 1A and 55). */
export const tint = (hex: string) => ({ background: `${hex}1A`, border: `1px solid ${hex}55`, color: hex });

export const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

/** Stepper buttons: the next value, never outside min and max. */
export const stepValue = (value: number, delta: 1 | -1, min = 0, max = Number.POSITIVE_INFINITY) => clamp(value + delta, min, max);

/** A chip in the Included step goes not chosen, included, not included, and back to not chosen. */
export type ChipState = "unset" | "included" | "excluded";
export const nextChipState = (state: ChipState): ChipState => (state === "unset" ? "included" : state === "included" ? "excluded" : "unset");
/** The package form only has included or not chosen (what is not included is typed separately). */
export const toggleChipState = (state: ChipState): ChipState => (state === "included" ? "unset" : "included");

export type StepDef = { id: string; title: string; /** The step has what it needs, so the bar shows a tick once you move on. */ complete?: boolean };

/** "Step 3 of 6". */
export const stepOf = (index: number, total: number) => `Step ${index + 1} of ${total}`;

/** The footer button: "Next: Dates", or nothing on the last step. */
export const nextLabel = (steps: StepDef[], index: number) => (index < steps.length - 1 ? `Next: ${steps[index + 1]!.title}` : "");

/** Where each step dot sits: the current step is cyan, a completed step you have left is a mint tick, the rest are numbered. */
export type StepDotState = "current" | "done" | "todo";
export const stepDotState = (steps: StepDef[], index: number, current: number): StepDotState => (index === current ? "current" : steps[index]!.complete ? "done" : "todo");

/** The connector after a step is mint only when that step is complete. */
export const stepLineComplete = (steps: StepDef[], index: number) => !!steps[index]!.complete;

/** "01", "02" ... as the step bar numbers its steps. */
export const stepNumber = (index: number) => String(index + 1).padStart(2, "0");

/** Keyboard moves in a tab or radio group: arrows wrap, Home and End jump. Returns the new index or null when the key is not one we handle. */
export function roveIndex(key: string, index: number, count: number): number | null {
  if (count <= 0) return null;
  if (key === "ArrowRight" || key === "ArrowDown") return (index + 1) % count;
  if (key === "ArrowLeft" || key === "ArrowUp") return (index - 1 + count) % count;
  if (key === "Home") return 0;
  if (key === "End") return count - 1;
  return null;
}

/** Whole money amounts as the design shows them: 4,380. Locale en-GB. */
export const formatAmount = (n: number) => Math.round(n).toLocaleString("en-GB");

/** Parses what a person types into a money field ("4,380", "£4380", " 4 380 ") to a number, or null when it is not a number. */
export function parseAmount(text: string): number | null {
  const cleaned = text.replace(/AED|SAR|SEK|kr(?:onor)?|[£$€,\s]/g, "");
  if (!cleaned) return null;
  const n = Number(cleaned);
  return Number.isFinite(n) && n >= 0 ? n : null;
}
