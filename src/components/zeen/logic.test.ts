import { describe, expect, it } from "vitest";
import { clamp, cx, formatAmount, nextChipState, nextLabel, parseAmount, roveIndex, stepDotState, stepLineComplete, stepNumber, stepOf, stepValue, tint, toggleChipState, type StepDef } from "./logic";

const steps: StepDef[] = [
  { id: "package", title: "Package", complete: true },
  { id: "travellers", title: "Travellers", complete: true },
  { id: "price", title: "Group price", complete: true },
  { id: "dates", title: "Dates", complete: true },
  { id: "included", title: "Included", complete: true },
  { id: "review", title: "Review", complete: false },
];

describe("tint", () => {
  it("builds the design's pill colours from one hex", () => {
    expect(tint("#3DDC97")).toEqual({ background: "#3DDC971A", border: "1px solid #3DDC9755", color: "#3DDC97" });
    expect(tint("#FF9BB0").background).toBe("#FF9BB01A");
  });
});

describe("cx", () => {
  it("joins what is set and skips the rest", () => {
    expect(cx("a", false, null, undefined, "b")).toBe("a b");
  });
});

describe("stepper", () => {
  it("clamps to the minimum and maximum", () => {
    expect(clamp(5, 0, 3)).toBe(3);
    expect(clamp(-2, 0, 3)).toBe(0);
    expect(stepValue(0, -1)).toBe(0);
    expect(stepValue(2, 1)).toBe(3);
    expect(stepValue(8, 1, 0, 8)).toBe(8);
    expect(stepValue(1, -1, 1, 8)).toBe(1);
  });
});

describe("chip states", () => {
  it("cycles not chosen, included, not included, not chosen", () => {
    expect(nextChipState("unset")).toBe("included");
    expect(nextChipState("included")).toBe("excluded");
    expect(nextChipState("excluded")).toBe("unset");
  });
  it("only toggles included in the package form", () => {
    expect(toggleChipState("unset")).toBe("included");
    expect(toggleChipState("included")).toBe("unset");
    expect(toggleChipState("excluded")).toBe("included");
  });
});

describe("step form", () => {
  it("numbers and labels the steps like the design", () => {
    expect(stepOf(2, 6)).toBe("Step 3 of 6");
    expect(stepNumber(0)).toBe("01");
    expect(stepNumber(5)).toBe("06");
    expect(nextLabel(steps, 0)).toBe("Next: Travellers");
    expect(nextLabel(steps, 4)).toBe("Next: Review");
    expect(nextLabel(steps, 5)).toBe("");
  });
  it("marks the current step, completed steps and the rest", () => {
    expect(stepDotState(steps, 2, 2)).toBe("current");
    expect(stepDotState(steps, 0, 2)).toBe("done");
    expect(stepDotState(steps, 5, 2)).toBe("todo");
    expect(stepDotState(steps, 5, 5)).toBe("current");
  });
  it("colours a connector only after a complete step", () => {
    expect(stepLineComplete(steps, 0)).toBe(true);
    expect(stepLineComplete(steps, 5)).toBe(false);
  });
});

describe("roveIndex", () => {
  it("wraps with the arrows and jumps with Home and End", () => {
    expect(roveIndex("ArrowRight", 5, 6)).toBe(0);
    expect(roveIndex("ArrowLeft", 0, 6)).toBe(5);
    expect(roveIndex("ArrowDown", 1, 6)).toBe(2);
    expect(roveIndex("Home", 3, 6)).toBe(0);
    expect(roveIndex("End", 3, 6)).toBe(5);
    expect(roveIndex("Enter", 3, 6)).toBeNull();
    expect(roveIndex("ArrowRight", 0, 0)).toBeNull();
  });
});

describe("money", () => {
  it("formats whole amounts with thousands separators", () => {
    expect(formatAmount(4380)).toBe("4,380");
    expect(formatAmount(1095.4)).toBe("1,095");
  });
  it("reads what people type", () => {
    expect(parseAmount("4,380")).toBe(4380);
    expect(parseAmount("£4380")).toBe(4380);
    expect(parseAmount(" 1 300 ")).toBe(1300);
    expect(parseAmount("")).toBeNull();
    expect(parseAmount("abc")).toBeNull();
    expect(parseAmount("-5")).toBeNull();
  });
});
