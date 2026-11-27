import { describe, expect, it, vi } from "vitest";
import { fillTemplate, listApprovedTemplates, usableTemplates } from "./templates";

const t = (over: Record<string, unknown>) => ({ name: "follow_up", language: "en_GB", status: "APPROVED", category: "UTILITY", components: [{ type: "BODY", text: "Hi {{1}}, about {{2}}." }], ...over });

describe("approved templates", () => {
  it("keeps approved templates with numbered variables", () => {
    expect(usableTemplates({ data: [t({})] })).toEqual([{ name: "follow_up", language: "en_GB", category: "UTILITY", body: "Hi {{1}}, about {{2}}.", params: 2 }]);
  });
  it("drops what it cannot send", () => {
    const data = [
      t({ status: "PENDING" }),
      t({ components: [{ type: "BODY", text: "Hi {{first_name}}" }] }),
      t({ components: [{ type: "HEADER", format: "IMAGE" }, { type: "BODY", text: "Hi" }] }),
      t({ components: [{ type: "BODY", text: "Hi" }, { type: "BUTTONS", buttons: [{ type: "URL", url: "https://x.com/{{1}}" }] }] }),
      t({ components: [] }),
    ];
    expect(usableTemplates({ data })).toEqual([]);
    expect(usableTemplates(null)).toEqual([]);
  });
  it("accepts a lower-case status", () => expect(usableTemplates({ data: [t({ status: "approved" })] })).toHaveLength(1));
  it("fills the variables", () => expect(fillTemplate("Hi {{1}}, about {{2}}. {{3}}", ["Emma", "Bali"])).toBe("Hi Emma, about Bali. {{3}}"));
  it("reports a refusal from Meta instead of an empty list", async () => {
    const fetcher = vi.fn(async () => new Response("no", { status: 403 })) as unknown as typeof fetch;
    expect(await listApprovedTemplates("waba", "tok", fetcher)).toEqual({ ok: false, error: "Meta did not return your templates (403)." });
  });
});
