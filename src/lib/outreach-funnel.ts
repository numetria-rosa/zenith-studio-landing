/* The cold-email funnel (Umrah and Zeen) from the two tables that hold it: OutreachContact (who was emailed, delivery, replies) and
   DemoHit (page views, engagement, checkout clicks). Pure, so the numbers are tested. */

import { checkoutName } from "@/lib/demo-events";

export type FunnelContact = { code: string; name: string; market: string; status: string; emailedAt: Date | null; repliedAt: Date | null; suppressed: boolean };
/** Visits that are the owner's own: Tunisia (no agency we write to is there) and the links our checks use. */
export const OWN_COUNTRY = "TN";
export const isOwnVisit = (h: { country: string | null; utmCampaign: string | null }) => h.country === OWN_COUNTRY || !!h.utmCampaign?.startsWith("zeen-test");
/** The same rule for a DemoHit query. The null cases are spelled out because SQL drops them from a plain "not". */
export const REAL_VISITS = {
  AND: [{ OR: [{ country: null }, { country: { not: OWN_COUNTRY } }] }, { OR: [{ utmCampaign: null }, { NOT: { utmCampaign: { startsWith: "zeen-test" } } }] }],
};

/** A person did this. Opening and scrolling alone is what email security scanners do, seconds after the email arrives. */
export const isPersonAction = (h: { kind: string; target: string | null }) => h.kind === "start" || h.kind === "checkout" || (h.kind === "engage" && !h.target?.startsWith("scroll:"));

export type FunnelHit = { kind: string; target: string | null; contact: string | null; utmCampaign: string | null; createdAt: Date };

export const MARKETS = ["zeen-uk", "zeen-us", "zeen-ca", "zeen-fr", "uk", "us", "ca", "au", "za", "fr"];
/** "zeen-uk" -> "Zeen, UK", "uk" -> "Umrah, UK". */
export const marketLabel = (m: string) => `${m.startsWith("zeen-") ? "Zeen" : "Umrah"}, ${m.replace("zeen-", "").toUpperCase()}`;
const marketOrder = (m: string) => (MARKETS.includes(m) ? MARKETS.indexOf(m) : MARKETS.length);

export type MarketRow = {
  market: string;
  agencies: number;
  /** First email already gone out; one planned for later is in `scheduled`. */
  emailed: number;
  scheduled: number;
  delivered: number;
  bounced: number;
  replied: number;
  /** All counted page views from that market's email and WhatsApp links, named or not. */
  views: number;
  /** Agencies whose own link was opened (can include a security scanner that looks like a browser). */
  openedAgencies: number;
  /** Agencies where a person did something on the page (see isPersonAction). */
  engagedAgencies: number;
  startClicks: number;
  checkoutClicks: number;
};

/** Which market a hit belongs to: the campaign tag (umrah-uk is "uk", zeen-uk stays "zeen-uk"), else the agency's own market. */
export function hitMarket(h: FunnelHit, byCode: Map<string, FunnelContact>): string | null {
  const m = h.utmCampaign?.match(/^(?:umrah-([a-z]{2})|(zeen-[a-z]{2}))(?:-|$)/)?.slice(1).find(Boolean);
  if (m) return m;
  return h.contact ? (byCode.get(h.contact)?.market ?? null) : null;
}

export function funnelByMarket(contacts: FunnelContact[], hits: FunnelHit[], now = new Date()): MarketRow[] {
  const byCode = new Map(contacts.map((c) => [c.code, c]));
  const rows = new Map<string, MarketRow>();
  const get = (market: string): MarketRow => {
    let r = rows.get(market);
    if (!r) {
      r = { market, agencies: 0, emailed: 0, scheduled: 0, delivered: 0, bounced: 0, replied: 0, views: 0, openedAgencies: 0, engagedAgencies: 0, startClicks: 0, checkoutClicks: 0 };
      rows.set(market, r);
    }
    return r;
  };
  for (const c of contacts) {
    const r = get(c.market);
    r.agencies++;
    if (c.emailedAt) r[c.emailedAt > now ? "scheduled" : "emailed"]++;
    if (c.status === "delivered") r.delivered++;
    if (c.status === "bounced" || c.status === "complained") r.bounced++;
    if (c.repliedAt) r.replied++;
  }
  const opened = new Map<string, Set<string>>();
  const engaged = new Map<string, Set<string>>();
  const add = (m: Map<string, Set<string>>, market: string, code: string) => {
    const set = m.get(market) ?? new Set<string>();
    set.add(code);
    m.set(market, set);
  };
  for (const h of hits) {
    const market = hitMarket(h, byCode);
    if (!market) continue;
    const r = get(market);
    if (h.contact && isPersonAction(h)) add(engaged, market, h.contact);
    if (h.kind === "view") {
      r.views++;
      if (h.contact) add(opened, market, h.contact);
    } else if (h.kind === "start") r.startClicks++;
    else if (h.kind === "checkout") r.checkoutClicks++;
  }
  for (const [m, set] of opened) get(m).openedAgencies = set.size;
  for (const [m, set] of engaged) get(m).engagedAgencies = set.size;
  return [...rows.values()].sort((a, b) => marketOrder(a.market) - marketOrder(b.market) || a.market.localeCompare(b.market));
}

export type AgencyRow = { code: string; name: string; market: string; replied: boolean; suppressed: boolean; score: number; did: string[]; lastAt: Date; /** False when it only opened and scrolled, which a scanner does too. */ person: boolean };

const POINTS: Record<string, [number, string]> = {
  checkout: [100, "Clicked checkout"],
  start: [30, "Clicked Get started"],
  play: [20, "Played the chat demo"],
  "video:end": [20, "Watched the walkthrough to the end"],
  video: [15, "Played the walkthrough"],
  "scroll:90": [15, "Scrolled to the end"],
  "time:120": [15, "Stayed 2+ minutes"],
  "scroll:50": [8, "Scrolled halfway"],
  "time:60": [8, "Stayed 1+ minute"],
  "time:30": [4, "Stayed 30+ seconds"],
  faq: [5, "Opened the FAQ"],
};

function pointsFor(key: string): [number, string] | null {
  if (POINTS[key]) return POINTS[key]!;
  if (key.startsWith("sim:")) return [10, "Ran a simulator scenario"];
  if (key.startsWith("view:")) return [10, "Looked at the dashboard tour"];
  return null;
}

/** Named agencies that opened their link, most interested first: a checkout click outranks everything, then the signs of reading. */
export function agenciesToFollowUp(contacts: FunnelContact[], hits: FunnelHit[]): AgencyRow[] {
  const byCode = new Map(contacts.map((c) => [c.code, c]));
  const acc = new Map<string, { score: number; did: Set<string>; lastAt: Date; views: number; person: boolean }>();
  for (const h of hits) {
    if (!h.contact || !byCode.has(h.contact)) continue;
    const a = acc.get(h.contact) ?? { score: 0, did: new Set<string>(), lastAt: h.createdAt, views: 0, person: false };
    if (h.createdAt > a.lastAt) a.lastAt = h.createdAt;
    if (h.kind === "view") a.views++;
    if (isPersonAction(h)) a.person = true;
    let p = h.kind === "view" ? null : pointsFor(h.kind === "engage" ? (h.target ?? "") : h.kind);
    const plan = h.kind === "checkout" ? checkoutName(h.target) : null;
    if (p && plan) p = [p[0], `${p[1]}: ${plan}`];
    if (p && !a.did.has(p[1])) {
      a.did.add(p[1]);
      a.score += p[0];
    }
    acc.set(h.contact, a);
  }
  return [...acc.entries()]
    .map(([code, a]) => {
      const c = byCode.get(code)!;
      const did = [...a.did];
      if (a.views > 0 && did.length === 0) did.push("Opened the page only");
      return { code, name: c.name, market: c.market, replied: !!c.repliedAt, suppressed: c.suppressed, score: a.score + (a.views > 0 ? 2 : 0), did, lastAt: a.lastAt, person: a.person };
    })
    .sort((a, b) => Number(b.person) - Number(a.person) || b.score - a.score || b.lastAt.getTime() - a.lastAt.getTime());
}

export type PostRow = { post: string; views: number; engaged: number; startClicks: number; checkoutClicks: number; lastAt: Date };

/** LinkedIn post links carry utm_campaign "linkedin-<post>" (e.g. linkedin-leads): one row per post, newest activity first. */
export function linkedinPosts(hits: FunnelHit[]): PostRow[] {
  const rows = new Map<string, PostRow>();
  for (const h of hits) {
    const post = h.utmCampaign?.match(/^linkedin-([a-z0-9-]{1,40})$/)?.[1];
    if (!post) continue;
    const r = rows.get(post) ?? { post, views: 0, engaged: 0, startClicks: 0, checkoutClicks: 0, lastAt: h.createdAt };
    if (h.kind === "view") r.views++;
    else if (h.kind === "engage") r.engaged += Number(isPersonAction(h));
    else if (h.kind === "start") r.startClicks++;
    else if (h.kind === "checkout") r.checkoutClicks++;
    if (h.createdAt > r.lastAt) r.lastAt = h.createdAt;
    rows.set(post, r);
  }
  return [...rows.values()].sort((a, b) => b.lastAt.getTime() - a.lastAt.getTime());
}
