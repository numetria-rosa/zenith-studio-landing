"use client";

import { useEffect, useId, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { UI_LANGS, UI_LANG_META, isUiLang, type UiLang } from "@/lib/whatsapp-umrah/ui-lang";
import { setUiLangAction } from "@/lib/whatsapp-umrah/ui-lang-action";
import { AGENT_NAME } from "@/lib/whatsapp-umrah/agent-name";
import { useT, useUiLang } from "./i18n";

/* Flag sprite, mounted once per picker. Plain SVG shapes, no emoji. */
const FLAGS = `
<defs><clipPath id="wa-flag-clip"><rect width="30" height="20" rx="3"/></clipPath></defs>
<symbol id="wa-flag-gb" viewBox="0 0 30 20"><g clip-path="url(#wa-flag-clip)"><rect width="30" height="20" fill="#012169"/><path d="M0 0L30 20M30 0L0 20" stroke="#fff" stroke-width="4"/><path d="M0 0L30 20M30 0L0 20" stroke="#C8102E" stroke-width="1.6"/><path d="M15 0V20M0 10H30" stroke="#fff" stroke-width="6"/><path d="M15 0V20M0 10H30" stroke="#C8102E" stroke-width="3.4"/></g></symbol>
<symbol id="wa-flag-us" viewBox="0 0 30 20"><g clip-path="url(#wa-flag-clip)"><rect width="30" height="20" fill="#fff"/><path d="M0 0h30v1.54H0zM0 3.08h30v1.54H0zM0 6.15h30v1.54H0zM0 9.23h30v1.54H0zM0 12.31h30v1.54H0zM0 15.38h30v1.54H0zM0 18.46h30V20H0z" fill="#B22234"/><rect width="13" height="10.77" fill="#3C3B6E"/></g></symbol>
<symbol id="wa-flag-fr" viewBox="0 0 30 20"><g clip-path="url(#wa-flag-clip)"><rect width="10" height="20" fill="#002654"/><rect x="10" width="10" height="20" fill="#fff"/><rect x="20" width="10" height="20" fill="#CE1126"/></g></symbol>
<symbol id="wa-flag-es" viewBox="0 0 30 20"><g clip-path="url(#wa-flag-clip)"><rect width="30" height="20" fill="#AA151B"/><rect y="5" width="30" height="10" fill="#F1BF00"/></g></symbol>
<symbol id="wa-flag-de" viewBox="0 0 30 20"><g clip-path="url(#wa-flag-clip)"><rect width="30" height="6.67" fill="#000"/><rect y="6.67" width="30" height="6.67" fill="#DD0000"/><rect y="13.33" width="30" height="6.67" fill="#FFCE00"/></g></symbol>
<symbol id="wa-flag-it" viewBox="0 0 30 20"><g clip-path="url(#wa-flag-clip)"><rect width="10" height="20" fill="#009246"/><rect x="10" width="10" height="20" fill="#fff"/><rect x="20" width="10" height="20" fill="#CE2B37"/></g></symbol>
<symbol id="wa-flag-pt" viewBox="0 0 30 20"><g clip-path="url(#wa-flag-clip)"><rect width="30" height="20" fill="#FF0000"/><rect width="12" height="20" fill="#006600"/><circle cx="12" cy="10" r="4.2" fill="#FFCC00"/><circle cx="12" cy="10" r="2.6" fill="#FF0000"/><rect x="10.6" y="8.4" width="2.8" height="3.4" rx="1" fill="#fff"/></g></symbol>
<symbol id="wa-flag-ae" viewBox="0 0 30 20"><g clip-path="url(#wa-flag-clip)"><rect width="30" height="20" fill="#fff"/><rect width="30" height="6.67" fill="#00732F"/><rect y="13.33" width="30" height="6.67" fill="#000"/><rect width="8" height="20" fill="#FF0000"/></g></symbol>
<symbol id="wa-flag-tr" viewBox="0 0 30 20"><g clip-path="url(#wa-flag-clip)"><rect width="30" height="20" fill="#E30A17"/><circle cx="11" cy="10" r="5" fill="#fff"/><circle cx="12.25" cy="10" r="4" fill="#E30A17"/><polygon points="15.0,10.0 16.5,9.5 16.5,7.9 17.5,9.2 19.0,8.7 18.0,10.0 19.0,11.3 17.5,10.8 16.5,12.1 16.5,10.5" fill="#fff"/></g></symbol>
<symbol id="wa-flag-se" viewBox="0 0 30 20"><g clip-path="url(#wa-flag-clip)"><rect width="30" height="20" fill="#006AA7"/><path d="M10.5 0V20M0 10H30" stroke="#FECC02" stroke-width="4"/></g></symbol>`;

const Flag = ({ code, big }: { code: string; big?: boolean }) => (
  <svg className={`shrink-0 rounded-[3px] shadow-[0_0_0_1px_rgba(255,255,255,.18),0_2px_6px_rgba(0,0,0,.35)] ${big ? "h-4 w-6" : "h-[15px] w-[22px]"}`} aria-hidden="true">
    <use href={`#wa-flag-${code}`} />
  </svg>
);

const Tag = ({ children }: { children: string }) => <span className="rounded-md bg-[rgba(255,255,255,.07)] px-1.5 py-0.5 font-mono text-[10.5px] text-[#A9AEBA]">{children}</span>;

/* Room the open menu needs: nine 42px options, the label and the hint line. */
const MENU_HEIGHT = 512;

/** The dashboard language picker. Saves the choice in a cookie, then reloads the page's server data. The menu is fixed-positioned so the sidebar's scroll area cannot clip it. */
export function LanguageSelect() {
  const lang = useUiLang();
  const t = useT();
  const router = useRouter();
  const [pending, start] = useTransition();
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [pos, setPos] = useState<{ left: number; top?: number; bottom?: number }>({ left: 0, top: 0 });
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const id = useId();
  const cur = UI_LANG_META[lang];

  const openMenu = () => {
    const r = trigger.current?.getBoundingClientRect();
    if (r) {
      const left = Math.max(8, Math.min(r.left, window.innerWidth - 280 - 8));
      /* The picker sits at the top of the sidebar, so the menu opens downward; on a short window it opens upward instead. */
      setPos(r.bottom + 10 + MENU_HEIGHT <= window.innerHeight ? { left, top: r.bottom + 10 } : { left, bottom: window.innerHeight - r.top + 10 });
    }
    setActive(UI_LANGS.indexOf(lang));
    setOpen(true);
  };
  const close = (refocus: boolean) => {
    setOpen(false);
    if (refocus) trigger.current?.focus();
  };
  const choose = (next: UiLang) => {
    close(true);
    if (next === lang || !isUiLang(next)) return;
    start(async () => {
      await setUiLangAction(next);
      router.refresh();
    });
  };

  useEffect(() => {
    if (!open) return;
    list.current?.focus();
    const away = (e: MouseEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    const shut = () => setOpen(false);
    document.addEventListener("mousedown", away);
    window.addEventListener("resize", shut);
    return () => {
      document.removeEventListener("mousedown", away);
      window.removeEventListener("resize", shut);
    };
  }, [open]);

  useEffect(() => {
    if (open) list.current?.children[active]?.scrollIntoView({ block: "nearest" });
  }, [open, active]);

  const onKey = (e: React.KeyboardEvent) => {
    const n = UI_LANGS.length;
    if (e.key === "ArrowDown") setActive((active + 1) % n);
    else if (e.key === "ArrowUp") setActive((active + n - 1) % n);
    else if (e.key === "Home") setActive(0);
    else if (e.key === "End") setActive(n - 1);
    else if (e.key === "Enter" || e.key === " ") choose(UI_LANGS[active]);
    else if (e.key === "Escape" || e.key === "Tab") return close(e.key === "Escape");
    else return;
    e.preventDefault();
  };

  return (
    <div ref={root} className="px-1 pb-4">
      <svg width="0" height="0" className="absolute" aria-hidden="true" dangerouslySetInnerHTML={{ __html: FLAGS }} />
      <button
        ref={trigger}
        type="button"
        disabled={pending}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={id}
        aria-label={t("Dashboard language")}
        onClick={() => (open ? close(true) : openMenu())}
        className={`flex h-11 w-full cursor-pointer items-center gap-[10px] rounded-[13px] border bg-[rgba(255,255,255,.04)] px-3 text-left text-[14.5px] text-frost shadow-[inset_0_1px_0_rgba(255,255,255,.06)] transition-[border-color,background,box-shadow] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan disabled:opacity-60 ${
          open ? "border-[rgba(92,200,255,.6)] shadow-[0_0_0_3px_rgba(92,200,255,.14)]" : "border-[rgba(255,255,255,.12)] hover:border-[rgba(255,255,255,.22)] hover:bg-[rgba(255,255,255,.07)]"
        }`}
      >
        <span className="flex min-w-0 flex-1 items-center gap-2 whitespace-nowrap">
          <Flag code={cur.flag} big />
          <span lang={lang === "en-US" ? "en" : lang}>{cur.native}</span>
          {cur.tag && <Tag>{cur.tag}</Tag>}
        </span>
        <svg className={`shrink-0 text-[#A9AEBA] transition-transform ${open ? "rotate-180" : ""}`} width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M6 9l6 6 6-6" />
        </svg>
      </button>

      {open && (
        <div
          className="fixed z-50 box-border w-[280px] rounded-[18px] border border-[rgba(255,255,255,.14)] bg-[#0E0F16] p-2 shadow-[0_30px_80px_rgba(0,0,0,.65),inset_0_1px_0_rgba(255,255,255,.06)]"
          style={{ left: pos.left, top: pos.top, bottom: pos.bottom }}
        >
          <div className="flex items-center gap-2 px-[10px] pb-[10px] pt-2 font-mono text-[10.5px] uppercase tracking-[.16em] text-dim">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
              <path d="M12 3a9 9 0 1 0 0 18a9 9 0 0 0 0-18zM3 12h18M12 3c3 3.5 3 14.5 0 18M12 3c-3 3.5-3 14.5 0 18" />
            </svg>
            {t("Dashboard language")}
          </div>
          <ul ref={list} id={id} role="listbox" tabIndex={-1} aria-label={t("Dashboard language")} aria-activedescendant={`${id}-${active}`} onKeyDown={onKey} className="m-0 list-none p-0 outline-none">
            {UI_LANGS.map((l, i) => {
              const m = UI_LANG_META[l];
              const selected = l === lang;
              return (
                <li
                  key={l}
                  id={`${id}-${i}`}
                  role="option"
                  aria-selected={selected}
                  onClick={() => choose(l)}
                  onMouseMove={() => active !== i && setActive(i)}
                  className={`flex h-[42px] cursor-pointer items-center gap-3 rounded-[10px] px-[10px] text-[14.5px] ${
                    selected ? "bg-[rgba(92,200,255,.10)] shadow-[inset_0_0_0_1px_rgba(92,200,255,.35)]" : active === i ? "bg-[rgba(255,255,255,.05)]" : ""
                  }`}
                >
                  <Flag code={m.flag} />
                  <span className="whitespace-nowrap" lang={l === "en-US" ? "en" : l}>
                    {m.native}
                  </span>
                  <span className="flex-1 whitespace-nowrap text-[12.5px] text-dim">{m.english}</span>
                  <svg className={`text-[#7FF0BD] ${selected ? "" : "invisible"}`} width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M5 12.5l4.5 4.5L19 7.5" />
                  </svg>
                </li>
              );
            })}
          </ul>
          <div className="mx-0.5 mb-0.5 mt-2 flex gap-2 border-t border-[rgba(255,255,255,.07)] px-[10px] pb-1 pt-[10px] text-[12px] leading-[1.45] text-dim">
            <svg className="mt-px shrink-0" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
              <path d="M12 3.5a8.5 8.5 0 1 0 0 17a8.5 8.5 0 0 0 0-17zM12 11v5M12 8h.01" />
            </svg>
            <span dir="auto">{t("Changes the dashboard only. {agent} always replies in the customer's language.", { agent: AGENT_NAME })}</span>
          </div>
        </div>
      )}
    </div>
  );
}
