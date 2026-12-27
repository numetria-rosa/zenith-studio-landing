"use client";

import Link, { useLinkStatus } from "next/link";
import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { useFormStatus } from "react-dom";
import { Icon } from "./Icon";
import { placeOf, SECTIONS } from "./nav";

export type Badges = Record<string, { n: number; tone?: "cyan" } | undefined>;

/* prefetch is off on purpose: every admin page is built fresh on the server, so preloading the menu asked for all of them after each click
   and made everything wait. The clicked item shows a spinner instead. */
const Wait = () => (useLinkStatus().pending ? <i className="wait" role="status" aria-label="Loading" /> : null);
const Badge = ({ badge }: { badge?: { n: number; tone?: "cyan" } }) => (badge?.n ? <span className={`badge${badge.tone === "cyan" ? " b-cy" : ""}`}>{badge.n}</span> : null);

function TestSwitch({ shown }: { shown: boolean }) {
  const { pending } = useFormStatus();
  return (
    <button className="link" type="submit" disabled={pending}>
      {pending ? "Switching..." : shown ? "Hide test data" : "Show test data"}
    </button>
  );
}

export function HqSidebar({ badges, ownerName, testsShown, toggleTests }: { badges: Badges; ownerName: string; testsShown: boolean; toggleTests: () => Promise<void> }) {
  const pathname = usePathname();
  const here = placeOf(pathname)?.section;
  // Marks this browser as the owner's, so its visits to the public pages are not counted.
  useEffect(() => void fetch("/api/admin/own-browser", { method: "POST" }).catch(() => {}), []);

  return (
    <aside className="side">
      <div className="brand">
        <span className="mark">
          <span className="zlogo" role="img" aria-label="Zenith Studio logo" style={{ width: 30, height: 30 }} />
        </span>
        <div>
          <b>
            Zenith HQ<span className="hq-tag">ADMIN</span>
          </b>
          <span>Zenith Studio · owner</span>
        </div>
      </div>
      <nav className="nav" aria-label="Admin">
        {SECTIONS.map((s) => {
          const waiting = s.tabs.map((t) => badges[t.href]).filter((b) => b?.n);
          return (
            <Link key={s.label} href={s.tabs[0].href} prefetch={false} aria-current={s === here ? "page" : undefined}>
              <Icon name={s.icon} size={18} />
              {s.label}
              <Wait />
              <Badge badge={{ n: waiting.reduce((n, b) => n + b!.n, 0), tone: waiting.every((b) => b!.tone === "cyan") ? "cyan" : undefined }} />
            </Link>
          );
        })}
      </nav>
      <div className="side-foot">
        <form action={toggleTests}>
          <TestSwitch shown={testsShown} />
        </form>
        <Link href="/admin/clients?new=1" prefetch={false} className="newc">
          <Icon name="plus" size={16} color="#04140C" strokeWidth={2.2} />
          New client
        </Link>
        <Link href="/admin/settings" prefetch={false} className="me" aria-current={pathname === "/admin/settings" ? "page" : undefined}>
          <span className="av">{ownerName.charAt(0).toUpperCase()}</span>
          <div>
            <b>{ownerName}</b>
            <span>Settings</span>
          </div>
          <Icon name="gear" size={18} color="#7D8392" />
        </Link>
      </div>
    </aside>
  );
}

/** The pages inside the current section. */
export function SectionTabs({ badges }: { badges: Badges }) {
  const place = placeOf(usePathname());
  if (!place || place.section.tabs.length < 2) return null;
  return (
    <nav className="seg tabs" aria-label={`${place.section.label} pages`}>
      {place.section.tabs.map((t) => (
        <Link key={t.href} href={t.href} prefetch={false} aria-current={t === place.tab ? "page" : undefined}>
          {t.label}
          <Wait />
          <Badge badge={badges[t.href]} />
        </Link>
      ))}
    </nav>
  );
}
