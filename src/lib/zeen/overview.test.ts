import { describe, expect, it } from "vitest";
import { awayWindow, busiestHour, needsYouQueue, topNames, zonedHour, type QueueLead } from "./overview";

const TZ = "Europe/London";
const iso = (d: Date) => d.toISOString();

describe("while you were away", () => {
  it("knows when a local hour happens, summer and winter", () => {
    expect(iso(zonedHour("2027-01-10", 18, TZ))).toBe("2027-01-10T18:00:00.000Z");
    expect(iso(zonedHour("2027-07-10", 18, TZ))).toBe("2027-07-10T17:00:00.000Z");
    expect(iso(zonedHour("2027-01-10", 9, "America/New_York"))).toBe("2027-01-10T14:00:00.000Z");
  });
  it("covers yesterday evening to this morning", () => {
    const w = awayWindow(new Date("2027-01-10T14:00:00Z"), TZ);
    expect([iso(w.from), iso(w.to)]).toEqual(["2027-01-09T18:00:00.000Z", "2027-01-10T09:00:00.000Z"]);
  });
  it("runs up to now before nine, and starts again after six in the evening", () => {
    expect(iso(awayWindow(new Date("2027-01-10T07:00:00Z"), TZ).to)).toBe("2027-01-10T07:00:00.000Z");
    expect(iso(awayWindow(new Date("2027-01-10T20:00:00Z"), TZ).from)).toBe("2027-01-10T18:00:00.000Z");
  });
  it("finds the busiest hour and the top names", () => {
    expect(busiestHour([new Date("2027-01-10T22:10:00Z"), new Date("2027-01-10T22:40:00Z"), new Date("2027-01-10T08:00:00Z")], TZ)).toBe(22);
    expect(busiestHour([], TZ)).toBeNull();
    expect(topNames(["Bali", "Dubai", "Bali", null, " "])).toEqual([{ name: "Bali", count: 2, pct: 100 }, { name: "Dubai", count: 1, pct: 50 }]);
  });
});

describe("needs you", () => {
  const lead = (over: Partial<QueueLead>): QueueLead => ({ conversationId: "c1", name: "Emma", hot: false, stage: "QUALIFIED", summary: "Bali", value: "£2,380", flagKind: null, waiting: false, ...over });
  const queue = needsYouQueue("/zeen/a", {
    leads: [lead({ conversationId: "h", hot: true }), lead({ conversationId: "e", stage: "QUOTE_SENT", flagKind: "expires" }), lead({ conversationId: "q", stage: "QUOTE_SENT", flagKind: "quiet" }), lead({ conversationId: "booked", hot: true, stage: "BOOKED" })],
    waiting: [{ conversationId: "w", name: "Daniel", summary: "Maldives", since: "Waiting since 07:42" }, { conversationId: "h", name: "Emma", summary: "Bali", since: "x" }],
    questions: [{ id: "u1", question: "Insurance?", count: 4 }, { id: "u2", question: "Kids club?", count: 2 }, { id: "u3", question: "Dogs?", count: 1 }],
  });
  it("orders by urgency and lists a chat only once", () => {
    expect(queue.map((i) => i.kind)).toEqual(["hot", "person", "expiring", "unanswered", "unanswered", "quiet"]);
    expect(queue.filter((i) => i.href.endsWith("c=h&quote=1"))).toHaveLength(1);
  });
  it("sends each item to the right place", () => {
    expect(queue[0]!.href).toBe("/zeen/a/inbox?c=h&quote=1");
    expect(queue[1]!.href).toBe("/zeen/a/inbox?c=w");
    expect(queue.find((i) => i.kind === "unanswered")!.href).toBe("/zeen/a/kb?tab=unanswered");
  });
  it("leaves out a hot lead that has already booked", () => expect(queue.some((i) => i.href.includes("booked"))).toBe(false));
});
