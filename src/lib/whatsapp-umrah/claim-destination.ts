/** Where a buyer lands after Whop's checkout redirect (/api/auth/claim). The most recent purchase wins, so someone who
    already has a service project and has just subscribed to the WhatsApp agent still lands on the WhatsApp dashboard. */
/** Each kind of agency has its own dashboard: travel agencies use Zeen's. */
export const agencyHref = (agencyId: string, vertical?: string | null) => (vertical === "travel" ? `/zeen/${agencyId}` : `/whatsapp-umrah/${agencyId}`);

export function claimDestination(input: {
  project: { id: string; createdAt: Date } | null;
  waMembership: { agencyId: string; createdAt: Date; vertical?: string | null } | null;
}): string {
  const { project, waMembership } = input;
  if (project && waMembership) {
    return waMembership.createdAt >= project.createdAt ? agencyHref(waMembership.agencyId, waMembership.vertical) : `/services/dashboard/${project.id}`;
  }
  if (waMembership) return agencyHref(waMembership.agencyId, waMembership.vertical);
  if (project) return `/services/dashboard/${project.id}`;
  return "/welcome";
}
