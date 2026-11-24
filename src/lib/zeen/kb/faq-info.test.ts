import { describe, expect, it } from "vitest";
import { cleanFaq, emptyFaq, faqToText, similarFaq } from "./faq";
import { cleanInfo, defaultInfoTitle, emptyInfo, infoToText, reviewDue } from "./info";

describe("faq", () => {
  it("cleans what the browser sent", () => {
    const f = cleanFaq({ question: " Can I pay in instalments? ", answer: "Yes.\n\n\n\nAfter the deposit.", alts: ["Monthly payments?", "Monthly payments?", ""], scope: "nope", category: "", evil: 1 });
    expect(f.question).toBe("Can I pay in instalments?");
    expect(f.answer).toBe("Yes.\n\nAfter the deposit.");
    expect(f.alts).toEqual(["Monthly payments?"]);
    expect(f.scope).toBe("all");
    expect(f.category).toBe("Booking & payments");
    expect("evil" in f).toBe(false);
  });
  it("caps the answer at 600 characters", () => expect(cleanFaq({ answer: "a".repeat(900) }).answer.length).toBe(600));
  it("writes the block the agent reads", () => {
    const t = faqToText({ ...emptyFaq(), question: "How much is the deposit?", answer: "£200 per person.", alts: ["Do I pay everything now?"], scope: "only", only: ["x"], handoffAfter: true }, ["Bali Escape"]);
    expect(t).toContain("FAQ: How much is the deposit?");
    expect(t).toContain("Answer (give this word for word): £200 per person.");
    expect(t).toContain("Customers also ask: Do I pay everything now?");
    expect(t).toContain("Only applies to: Bali Escape");
    expect(t).toContain("hand the chat to the team");
  });
  it("finds a similar question and ignores an unrelated one", () => {
    const others = [{ id: "1", question: "How much is the deposit?" }, { id: "2", question: "Which airports do you fly from?" }];
    expect(similarFaq("Can I pay the deposit in instalments?", others)?.id).toBe("1");
    expect(similarFaq("Is there a kids club?", others)).toBeNull();
    expect(similarFaq("", others)).toBeNull();
  });
});

describe("info", () => {
  it("cleans, keeps a good link and drops a bad one", () => {
    expect(cleanInfo({ title: "Visas", type: "visas", sourceUrl: "https://www.gov.uk/x" }).sourceUrl).toBe("https://www.gov.uk/x");
    expect(cleanInfo({ sourceUrl: "javascript:alert(1)" }).sourceUrl).toBe("");
    expect(cleanInfo({ type: "nope" }).type).toBe("other");
  });
  it("asks for official advice on visas by default", () => {
    expect(emptyInfo("visas").officialAdvice).toBe(true);
    expect(cleanInfo({ type: "visas" }).officialAdvice).toBe(true);
    expect(cleanInfo({ type: "visas", officialAdvice: false }).officialAdvice).toBe(false);
    expect(emptyInfo("about").officialAdvice).toBe(false);
  });
  it("is due for review when its time has passed since it was saved", () => {
    const saved = "2027-01-01T10:00:00.000Z";
    expect(reviewDue({ reviewEvery: "3m", reviewedAt: saved }, new Date("2027-03-31"))).toBe(false);
    expect(reviewDue({ reviewEvery: "3m", reviewedAt: saved }, new Date("2027-04-02"))).toBe(true);
    expect(reviewDue({ reviewEvery: "never", reviewedAt: saved }, new Date("2030-01-01"))).toBe(false);
    expect(reviewDue({ reviewEvery: "1m", reviewedAt: "" }, new Date("2030-01-01"))).toBe(false);
  });
  it("names the standard cards", () => {
    expect(defaultInfoTitle("about", "Bluewave Travel")).toBe("About Bluewave Travel");
    expect(defaultInfoTitle("protection", "X", "GB")).toBe("ATOL & financial protection");
    expect(defaultInfoTitle("protection", "X", "US")).toBe("Financial protection");
  });
  it("writes the block the agent reads", () => {
    const t = infoToText({ ...emptyInfo("visas"), title: "Visas: Bali", content: "Visa on arrival, 30 days.", useWhen: "Visas for Bali", destinations: ["Bali"], sourceUrl: "https://www.gov.uk/x" });
    expect(t).toContain("Info: Visas: Bali (Visas & documents)");
    expect(t).toContain("Use when customers ask about: Visas for Bali");
    expect(t).toContain("check official advice");
  });
});
