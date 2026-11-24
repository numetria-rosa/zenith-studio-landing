import { describe, expect, it } from "vitest";
import { firstName, greeting, initialOf, shellStatus, teamLine } from "./shell";

describe("shellStatus", () => {
  const base = { status: "LIVE", agentPausedAt: null, connected: true };
  it("is mint when live", () => expect(shellStatus(base)).toEqual({ color: "#3DDC97", text: "Zeen is live" }));
  it("is ember when WhatsApp is not connected, even if live", () => expect(shellStatus({ ...base, connected: false }).color).toBe("#FF9BB0"));
  it("is amber when the owner paused it", () => expect(shellStatus({ ...base, agentPausedAt: new Date() })).toEqual({ color: "#FFD27A", text: "Zeen is paused" }));
  it("is amber while still onboarding", () => expect(shellStatus({ ...base, status: "ONBOARDING" }).text).toBe("Not live yet"));
});

describe("names", () => {
  it("greets by the hour", () => {
    expect(greeting(8)).toBe("Good morning");
    expect(greeting(12)).toBe("Good afternoon");
    expect(greeting(19)).toBe("Good evening");
  });
  it("takes the first name, then falls back to the email", () => {
    expect(firstName("Sarah Collins")).toBe("Sarah");
    expect(firstName(null, "sam@x.com")).toBe("sam");
    expect(firstName("  ")).toBe("there");
  });
  it("uses an upper-case initial", () => expect(initialOf("sarah")).toBe("S"));
  it("describes the team", () => {
    expect(teamLine("OWNER", 3)).toBe("Owner · 3 on team");
    expect(teamLine("AGENT", 2)).toBe("Team member · 2 on team");
    expect(teamLine("OWNER", 1)).toBe("Owner");
  });
});
