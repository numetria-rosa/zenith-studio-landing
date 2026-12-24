/* What a model provider never needs: the customer's contact details and name. Removed from the customer's own text before it
   goes to ANY model (Groq, the backups, Claude), so the DPA can say personal identifiers are not sent. Best effort on patterns:
   a name or a health detail written in free text can't be caught reliably, which is why every provider is still vetted too.
   Passport and card numbers never get here (pre-guards.ts hands those off first). Prices, dates and party sizes are left alone. */

const EMAIL = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g;
const URL_LINK = /\bhttps?:\/\/\S+|\bwww\.\S+/gi;
// +44 7700 900123, 0044 7700 900123, (+44) 07700-900-123: starts with + or 00, then at least 8 more digits.
const INTERNATIONAL_PHONE = /(?<![\w/.,-])(?:\+|00)\s?\d[\d\s().-]{7,17}\d(?![\w])/g;
// 07700 900123, 020 7946 0958, 01632-960-001: a leading 0, then a UK-style grouping.
const UK_PHONE = /(?<![\w/.,-])0\d{2,4}[\s.-]?\d{3,4}[\s.-]?\d{3,4}(?![\w/])/g;
const LONG_NUMBER = /(?<![\w/.,-])\d{9,}(?![\w])/g;
const UK_POSTCODE = /\b[A-Z]{1,2}\d[A-Z\d]?\s?\d[A-Z]{2}\b/gi;
// "my name is Aisha Khan", "je m'appelle Karim", "mi chiamo Luca". The name is up to two words after the phrase.
const NAME_INTRO = /(?<![\p{L}])((?:my name is|my name's|i am called|i'm called|je m['’]appelle|mon nom est|mi chiamo|me llamo|ich hei(?:ß|ss)e|mein name ist|me chamo|meu nome é|jag heter|mitt namn är|benim adım|adım|اسمي|میرا نام)\s+)([\p{L}'’-]+(?:\s+[\p{L}'’-]+)?)/giu;

export function redactPersonal(text: string): string {
  return text
    .replace(/[٠-٩]/g, (c) => String(c.charCodeAt(0) - 0x0660)) // Arabic and Urdu digits, so a phone number written in them is caught too
    .replace(/[۰-۹]/g, (c) => String(c.charCodeAt(0) - 0x06f0))
    .replace(EMAIL, "[email removed]")
    .replace(URL_LINK, "[link removed]")
    .replace(INTERNATIONAL_PHONE, "[phone removed]")
    .replace(UK_PHONE, "[phone removed]")
    .replace(LONG_NUMBER, "[number removed]")
    .replace(UK_POSTCODE, "[postcode removed]")
    .replace(NAME_INTRO, "$1[name removed]");
}
