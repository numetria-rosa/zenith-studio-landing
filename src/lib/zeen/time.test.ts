import { describe, expect, it } from "vitest";
import { timeAgo } from "./time";

describe("timeAgo", () => {
  const now = new Date("2027-03-10T12:00:00Z");
  const ago = (ms: number) => new Date(now.getTime() - ms);
  it("words how long ago", () => {
    expect(timeAgo(ago(20_000), now)).toBe("just now");
    expect(timeAgo(ago(12 * 60_000), now)).toBe("12m ago");
    expect(timeAgo(ago(2 * 3_600_000), now)).toBe("2h ago");
    expect(timeAgo(ago(30 * 3_600_000), now)).toBe("Yesterday");
    expect(timeAgo(ago(3 * 86_400_000), now)).toBe("3 days ago");
    expect(timeAgo(ago(60 * 86_400_000), now)).toBe("9 Jan 2027");
  });
});
