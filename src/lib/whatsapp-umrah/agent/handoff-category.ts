/* The kind of handoff, worked out from the plain-English reason stored with it (reasons.ts and the inbound code), so
   old handoffs get a category too and the database does not change. Order matters: the first match wins. */

export const HANDOFF_CATEGORIES = {
  knowledge: { label: "Not in knowledge base", color: "#FFD27A" },
  cancellation: { label: "Cancellation or change", color: "#FFB27A" },
  complaint: { label: "Complaint", color: "#FF9BB0" },
  payment: { label: "Payment or refund", color: "#FF9BB0" },
  emergency: { label: "Emergency", color: "#FF7A7A" },
  person: { label: "Asked for a person", color: "#9BDDFF" },
  visa: { label: "Visa or legal", color: "#C9B6FF" },
  documents: { label: "Documents or card details", color: "#C9B6FF" },
  booking: { label: "Ready to book", color: "#3DDC97" },
  team: { label: "Team took over", color: "#7D8392" },
  technical: { label: "Technical problem", color: "#7D8392" },
  other: { label: "Needs a person", color: "#7D8392" },
} as const;

export type HandoffCategory = keyof typeof HANDOFF_CATEGORIES;

const RULES: [HandoffCategory, RegExp][] = [
  ["emergency", /emergency/],
  ["complaint", /complaint/],
  ["cancellation", /cancel or change a booking/],
  ["payment", /payment|refund/],
  ["person", /speak to a person/],
  ["visa", /visa|immigration|religious ruling/],
  ["documents", /passport|card number|photo, document|voice note|location or contact/],
  ["booking", /ready to book/],
  ["team", /manual takeover|staff replied/],
  ["technical", /technical problem/],
  ["knowledge", /knowledge base|price, date or number|usable answer|wasn't sure/],
];

export function handoffCategory(reason: string | null | undefined): HandoffCategory {
  const text = (reason ?? "").toLowerCase();
  return RULES.find(([, re]) => re.test(text))?.[0] ?? "other";
}
