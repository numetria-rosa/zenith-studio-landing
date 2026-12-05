import { createElement, type FC, type ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { UiLangProvider } from "./i18n";
import type { UiLang } from "@/lib/whatsapp-umrah/ui-lang";
import { LanguageSelect } from "./LanguageSelect";
import { SidebarNav } from "@/app/(dashboard)/whatsapp-umrah/[agencyId]/SidebarNav";

vi.mock("next/navigation", () => ({ usePathname: () => "/whatsapp-umrah/a1", useRouter: () => ({ refresh: () => {} }) }));
vi.mock("@/lib/whatsapp-umrah/ui-lang-action", () => ({ setUiLangAction: async () => {} }));

const render = (lang: UiLang, node: ReactNode) => renderToStaticMarkup(createElement(UiLangProvider as FC<{ lang: UiLang; children?: ReactNode }>, { lang }, node));
const nav = () => createElement(SidebarNav, { base: "/whatsapp-umrah/a1", waiting: 2 });

describe("dashboard language", () => {
  it("shows the sidebar in French, and in English by default", () => {
    const fr = render("fr", nav());
    for (const word of ["Boîte de réception", "Prospects", "Statistiques", "Réglages", "Base de connaissances"]) expect(fr).toContain(word);
    expect(fr).not.toContain("Knowledge base");
    const en = render("en", nav());
    expect(en).toContain("Knowledge base");
    expect(en).not.toContain("Réglages");
  });
  it("shows the language picker set to the current language, with its label in that language", () => {
    const fr = render("fr", createElement(LanguageSelect));
    expect(fr).toContain("Langue du tableau de bord");
    expect(fr).toContain("Français");
    expect(fr).toContain("#wa-flag-fr");
    expect(render("en-US", createElement(LanguageSelect))).toContain(">US<");
    expect(render("fr", createElement(LanguageSelect))).not.toContain("العربية");
  });
});
