import { describe, expect, it } from "vitest";
import { withoutRepeatedQuestion } from "./repeat-question";

const history = "Customer: what trips do you have?\nAI: Here are our trips.\n\nWhich departure airport would you prefer?";

describe("a question the chat already holds is not asked again", () => {
  it("drops a closing question that was asked last turn", () => {
    expect(withoutRepeatedQuestion("Yes, you can pay in three instalments.\n\nWhich departure airport would you prefer?", history)).toBe("Yes, you can pay in three instalments.");
  });
  it("ignores case, punctuation and spacing", () => {
    expect(withoutRepeatedQuestion("We are closed on Sundays.\n\nwhich departure airport would you prefer?", history)).toBe("We are closed on Sundays.");
  });
  it("keeps a new question, a question inside a paragraph, and a reply that is only the question", () => {
    expect(withoutRepeatedQuestion("It is £549.\n\nHow many people are travelling?", history)).toContain("How many people");
    expect(withoutRepeatedQuestion("Which departure airport would you prefer? We fly from two.", history)).toContain("Which departure");
    expect(withoutRepeatedQuestion("Which departure airport would you prefer?", history)).toBe("Which departure airport would you prefer?");
  });
  it("keeps everything when there is no history", () => {
    expect(withoutRepeatedQuestion("Yes.\n\nWhich departure airport would you prefer?", "")).toContain("Which departure");
  });
});
