import type { IconName } from "./Icon";

/* The admin menu: six places, and the pages inside each one as tabs at the top. `also` lists older pages that belong to a tab but have none of their own. */
export type Tab = { href: string; label: string; also?: string[] };
export type Section = { label: string; icon: IconName; tabs: Tab[] };

export const SECTIONS: Section[] = [
  { label: "Overview", icon: "grid", tabs: [{ href: "/admin", label: "Today" }, { href: "/admin/tasks", label: "Tasks" }] },
  { label: "Zeen", icon: "chat", tabs: [{ href: "/admin/zeen", label: "Agencies" }, { href: "/admin/whatsapp-umrah", label: "WhatsApp numbers" }] },
  { label: "Zeen Business", icon: "mail", tabs: [{ href: "/admin/zeen-business", label: "Requests" }] },
  { label: "Outreach", icon: "flag", tabs: [{ href: "/admin/outreach-funnel", label: "Results" }, { href: "/admin/demo-visits", label: "Page visits" }, { href: "/admin/outreach", label: "Other campaigns" }] },
  {
    label: "Clients",
    icon: "users",
    tabs: [
      { href: "/admin/clients", label: "All clients", also: ["/admin/projects"] },
      { href: "/admin/onboarding", label: "Setups" },
      { href: "/admin/agents", label: "Agents" },
      { href: "/admin/requests", label: "Requests", also: ["/admin/service-requests"] },
      { href: "/admin/changes", label: "Agent changes" },
    ],
  },
  {
    label: "Sales",
    icon: "card",
    tabs: [
      { href: "/admin/leads", label: "Leads", also: ["/admin/paid-audits"] },
      { href: "/admin/audits", label: "Audits" },
      { href: "/admin/proposals", label: "Proposals" },
      { href: "/admin/billing", label: "Billing" },
      { href: "/admin/services", label: "Services", also: ["/admin/service-catalog", "/admin/insurance-ai-team"] },
    ],
  },
];

const under = (path: string, href: string) => (href === "/admin" ? path === href : path === href || path.startsWith(`${href}/`));

/** The section and tab a page belongs to, or null (Settings). */
export function placeOf(path: string): { section: Section; tab: Tab } | null {
  for (const section of SECTIONS) for (const tab of section.tabs) if ([tab.href, ...(tab.also ?? [])].some((h) => under(path, h))) return { section, tab };
  return null;
}
