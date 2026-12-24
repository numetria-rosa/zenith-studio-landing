import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { UI_FR } from "./ui-fr";
import { UI_ES } from "./ui-es";
import { UI_DE } from "./ui-de";
import { UI_IT } from "./ui-it";
import { UI_PT } from "./ui-pt";
import { UI_AR } from "./ui-ar";
import { UI_TR } from "./ui-tr";
import { UI_SV } from "./ui-sv";
import { UI_LANGS, UI_LANG_META, fill, langFromAcceptLanguage, translate, uiLocale } from "./ui-lang";

// Every t("English text") in the dashboard code must have an entry in every dashboard language, and an entry must keep its {placeholders}.
const DICTS = { fr: UI_FR, es: UI_ES, de: UI_DE, it: UI_IT, pt: UI_PT, tr: UI_TR, sv: UI_SV };
const ROOTS = ["src/app/(dashboard)/whatsapp-umrah", "src/components/wa", "src/app/(dashboard)/zeen", "src/components/zeen"];
const files: string[] = [];
const walk = (dir: string) => {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p);
    else if (/\.tsx?$/.test(name) && !/\.test\./.test(name) && !/^(i18n|LanguageSelect)\.tsx$/.test(name)) files.push(p);
  }
};
ROOTS.forEach(walk);
const keys = new Map<string, string>();
for (const f of files) {
  const src = readFileSync(f, "utf8");
  for (const m of src.matchAll(/(?<![\w.$])tl?\(\s*"((?:[^"\\\n]|\\.)*)"/g)) keys.set(JSON.parse(`"${m[1]}"`), f);
}
const placeholders = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(",");

describe.each(Object.entries(DICTS))("dashboard %s", (_lang, dict) => {
  it("has an entry for every t() text in the code", () => {
    const missing = [...keys.keys()].filter((k) => !(k in dict));
    expect(missing).toEqual([]);
  });
  it("keeps the {placeholders} of every entry", () => {
    const wrong = Object.entries(dict).filter(([en, text]) => placeholders(en) !== placeholders(text)).map(([en]) => en);
    expect(wrong).toEqual([]);
  });
  it("has the same texts as the French dictionary", () => {
    expect(Object.keys(dict)).toEqual(Object.keys(UI_FR));
  });
});

// Arabic is hidden from the picker (see ui-lang.ts), so it is only held to keeping its placeholders, not to covering every new text.
it("keeps the {placeholders} of every Arabic entry", () => {
  const wrong = Object.entries(UI_AR).filter(([en, text]) => placeholders(en) !== placeholders(text)).map(([en]) => en);
  expect(wrong).toEqual([]);
});

describe("dashboard language", () => {
  it("translates, leaves English alone, and falls back to English for an unknown text", () => {
    expect(translate("fr", "Settings")).toBe("Réglages");
    expect(translate("es", "Settings")).toBe("Ajustes");
    expect(translate("en", "Settings")).toBe("Settings");
    expect(translate("en-US", "Settings")).toBe("Settings");
    expect(translate("fr", "A text nobody translated")).toBe("A text nobody translated");
  });
  it("fills placeholders after translating", () => {
    expect(fill(translate("fr", "{agentName} is on"), { agentName: "Zeen" })).toBe("Zeen est activé");
  });
  it("picks the browser's first language when the dashboard has it, UK English otherwise", () => {
    expect(langFromAcceptLanguage("fr-FR,fr;q=0.9,en;q=0.8")).toBe("fr");
    expect(langFromAcceptLanguage("de-AT,de;q=0.9")).toBe("de");
    expect(langFromAcceptLanguage("ar-SA,ar;q=0.9")).toBe("en");
    expect(langFromAcceptLanguage("en-US,en;q=0.9")).toBe("en-US");
    expect(langFromAcceptLanguage("en-GB,en;q=0.9,fr;q=0.5")).toBe("en");
    expect(langFromAcceptLanguage("ja-JP,ja;q=0.9")).toBe("en");
    expect(langFromAcceptLanguage(null)).toBe("en");
  });
  it("gives every language a locale, a flag and a name", () => {
    expect(uiLocale("fr")).toBe("fr-FR");
    for (const l of UI_LANGS) {
      expect(uiLocale(l)).toBeTruthy();
      expect(UI_LANG_META[l].flag).toBeTruthy();
      expect(UI_LANG_META[l].native).toBeTruthy();
    }
  });
});
