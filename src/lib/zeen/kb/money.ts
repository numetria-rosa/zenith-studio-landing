/* Money in the Zeen travel knowledge base: whole amounts in the agency's own currency, shown with its symbol. */

export type Currency = "GBP" | "USD" | "CAD" | "AUD" | "ZAR" | "EUR" | "AED" | "SAR" | "SEK";

const SYMBOL: Record<Currency, string> = { GBP: "£", USD: "$", CAD: "$", AUD: "$", ZAR: "R", EUR: "€", AED: "AED ", SAR: "SAR ", SEK: "SEK " };

export const symbolFor = (c: Currency) => SYMBOL[c];

/** "£1,190" (and "£1,190.50" when there are pence). */
export function formatMoney(amount: number, currency: Currency = "GBP"): string {
  const fixed = Number.isInteger(amount) ? amount.toLocaleString("en-GB") : amount.toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return `${SYMBOL[currency]}${fixed}`;
}

/** Reads what a person types ("£1,090", "1 090.50", and the French or German "1.090,50" or "790,50", the Swedish "11 900 kr") into a number, or null
    when it is empty or can't be read for certain. A comma or dot followed by exactly three digits separates thousands.
    (\s also covers the non-breaking spaces some spreadsheets put between thousands.) */
export function parseMoney(text: string | number | null | undefined): number | null {
  if (typeof text === "number") return Number.isFinite(text) && text >= 0 ? text : null;
  const raw = String(text ?? "").replace(/AED|SAR|SEK|kr(?:onor)?\.?|:-|[£$€R\s]/g, "");
  const plain = /^\d+(\.\d{1,2})?$/.test(raw) ? raw
    : /^\d{1,3}(,\d{3})+(\.\d{1,2})?$/.test(raw) ? raw.replace(/,/g, "")
    : /^\d{1,3}(\.\d{3})+(,\d{1,2})?$/.test(raw) ? raw.replace(/\./g, "").replace(",", ".")
    : /^\d+,\d{1,2}$/.test(raw) ? raw.replace(",", ".")
    : null;
  return plain === null ? null : Number(plain);
}

/** A whole number from typed text ("7", " 12 "), or null. */
export function parseCount(text: string | number | null | undefined): number | null {
  const n = typeof text === "number" ? text : /^\s*\d+\s*$/.test(String(text ?? "")) ? Number(text) : NaN;
  return Number.isInteger(n) && n >= 0 ? n : null;
}
