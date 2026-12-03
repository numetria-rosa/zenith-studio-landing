/* A model that was told not to repeat itself still sometimes ends a reply with the very question it asked last turn that the
   customer did not answer (seen live, 2026-11-30: "Which departure airport would you prefer?" four times in a row). The
   prompt says not to; this is the backstop. Only a closing paragraph that is a question and is word for word in the chat so
   far is removed, and only when something else is left to send. */

const plain = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();

export function withoutRepeatedQuestion(reply: string, conversationHistory: string): string {
  const paragraphs = reply.trim().split(/\n{2,}/);
  const last = paragraphs[paragraphs.length - 1] ?? "";
  if (paragraphs.length < 2 || !/[?؟？]\s*$/.test(last)) return reply;
  const seen = plain(conversationHistory);
  return plain(last).length >= 8 && seen.includes(plain(last)) ? paragraphs.slice(0, -1).join("\n\n") : reply;
}
