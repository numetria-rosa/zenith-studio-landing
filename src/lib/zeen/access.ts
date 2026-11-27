import { notFound, redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { getOwnedAgency } from "@/lib/whatsapp-umrah/dashboard-data";
import { asVertical } from "@/lib/whatsapp-umrah/vertical";

/** For every page under /zeen/[agencyId]. The layout checks too, but Next does not run a layout again on every navigation, so a page must
    never rely on it: without this, one agency could ask for another agency's page. Anything that fails is a plain "not found". */
export async function requireTravelPage(agencyId: string) {
  const session = await auth();
  if (!session?.user?.id) notFound();
  const agency = await getOwnedAgency(agencyId, session.user.id);
  if (!agency || asVertical(agency.vertical) !== "travel") notFound();
  return { agency, userId: session.user.id };
}

/** For server actions: the signed-in person, proven to belong to this travel agency. An id from the browser is only ever used together with it. */
export async function requireTravelMember(agencyId: string) {
  const session = await auth();
  if (!session?.user?.id) redirect("/sign-in");
  const agency = await getOwnedAgency(agencyId, session.user.id);
  if (!agency || asVertical(agency.vertical) !== "travel") throw new Error("not_found");
  const me = await db.waMembership.findFirst({ where: { agencyId: agency.id, userId: session.user.id }, select: { role: true } });
  return { agency, userId: session.user.id, userName: session.user.name?.trim() || session.user.email?.split("@")[0] || "Teammate", role: me?.role ?? "AGENT" };
}

export type ActionDone = { ok: true } | { ok: false; error: string };
