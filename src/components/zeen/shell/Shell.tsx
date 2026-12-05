import type { ReactNode } from "react";
import { UiLangProvider } from "@/components/wa/i18n";
import { getUiLang } from "@/lib/whatsapp-umrah/ui-lang-server";
import { Sidebar, type SidebarProps } from "./Sidebar";

/** The app frame: sidebar plus the main column. `main` has min-width 0 so wide content never pushes the page sideways, and the cyan glow sits top-right. */
export async function Shell({ sidebar, children }: { sidebar: SidebarProps; children: ReactNode }) {
  const lang = await getUiLang();
  return (
    <UiLangProvider lang={lang}>
    <div lang={lang === "en-US" ? "en" : lang} className="flex min-h-screen bg-void font-sans leading-[normal] text-frost">
      <Sidebar {...sidebar} />
      <main className="relative box-border min-w-0 flex-1 px-11 pb-11 pt-9">
        <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
          <div className="absolute -right-[260px] -top-[320px] size-[900px] rounded-full" style={{ background: "radial-gradient(circle, rgba(92,200,255,0.12), rgba(5,6,10,0) 62%)" }} />
        </div>
        <div className="relative">{children}</div>
      </main>
    </div>
    </UiLangProvider>
  );
}
