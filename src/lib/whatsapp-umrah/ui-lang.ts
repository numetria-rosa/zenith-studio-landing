import { UI_FR } from "./ui-fr";
import { UI_ES } from "./ui-es";
import { UI_DE } from "./ui-de";
import { UI_IT } from "./ui-it";
import { UI_PT } from "./ui-pt";
import { UI_AR } from "./ui-ar";
import { UI_TR } from "./ui-tr";

/* The language of the agency dashboard (not the language the agent replies in: that is agent/types.ts LANGUAGES). The English
   text in the code is the key, so a screen without an entry simply shows English. The choice is saved in a cookie by the
   language dropdown; until it is used, the browser's first language is used when the dashboard has it.
   "en" is UK English (the text as written) and "en-US" is the same text with US date and number formats. */

export const UI_LANGS = ["en", "en-US", "fr", "es", "de", "it", "pt", "ar", "tr"] as const;
export type UiLang = (typeof UI_LANGS)[number];
export const UI_LANG_COOKIE = "wa_ui_lang";

/** What the dropdown shows: the language's own name, its English name, a UK / US tag where two share a name, and the flag in LangFlags. */
export const UI_LANG_META: Record<UiLang, { native: string; english: string; tag?: string; flag: string }> = {
  en: { native: "English", english: "UK", tag: "UK", flag: "gb" },
  "en-US": { native: "English", english: "US", tag: "US", flag: "us" },
  fr: { native: "Français", english: "French", flag: "fr" },
  es: { native: "Español", english: "Spanish", flag: "es" },
  de: { native: "Deutsch", english: "German", flag: "de" },
  it: { native: "Italiano", english: "Italian", flag: "it" },
  pt: { native: "Português", english: "Portuguese", flag: "pt" },
  ar: { native: "العربية", english: "Arabic", flag: "ae" },
  tr: { native: "Türkçe", english: "Turkish", flag: "tr" },
};

const DICTIONARIES: Partial<Record<UiLang, Record<string, string>>> = { fr: UI_FR, es: UI_ES, de: UI_DE, it: UI_IT, pt: UI_PT, ar: UI_AR, tr: UI_TR };

export function isUiLang(value: unknown): value is UiLang {
  return typeof value === "string" && (UI_LANGS as readonly string[]).includes(value);
}

/** The dashboard language for the browser's first language (the Accept-Language header): en-US for US English, UK English for any other English or a language the dashboard does not have. */
export function langFromAcceptLanguage(header: string | null | undefined): UiLang {
  const first = (header ?? "").split(",")[0]?.split(";")[0]?.trim().toLowerCase() ?? "";
  if (first === "en-us") return "en-US";
  const base = first.split("-")[0];
  return isUiLang(base) && base !== "en-US" ? base : "en";
}

export function translate(lang: UiLang, text: string): string {
  return DICTIONARIES[lang]?.[text] ?? text;
}

/** Fills "{n}"-style placeholders after translating, for text that carries a number or a name. */
export function fill(text: string, values: Record<string, string | number>): string {
  return text.replace(/\{(\w+)\}/g, (m, k) => (k in values ? String(values[k]) : m));
}

/** The date and number locale that goes with the language. Arabic keeps Western digits so prices read the same as in the knowledge base. */
const LOCALES: Record<UiLang, string> = { en: "en-GB", "en-US": "en-US", fr: "fr-FR", es: "es-ES", de: "de-DE", it: "it-IT", pt: "pt-PT", ar: "ar-AE-u-nu-latn", tr: "tr-TR" };
export const uiLocale = (lang: UiLang) => LOCALES[lang];
