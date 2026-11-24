import { notFound, redirect } from "next/navigation";
import { Shell } from "@/components/zeen/shell/Shell"; // not from the barrel: it reads cookies, so it is server-only
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { getOwnedAgency, getUsageSummary } from "@/lib/whatsapp-umrah/dashboard-data";
import { countWaitingConversations } from "@/lib/whatsapp-umrah/handoff-alerts";
import { needsTerms } from "@/lib/whatsapp-umrah/terms";
import { asVertical } from "@/lib/whatsapp-umrah/vertical";
import { countOpenUnanswered } from "@/lib/zeen/kb/store";
import { initialOf, shellStatus, teamRole } from "@/lib/zeen/shell";
import { TermsGate } from "./TermsGate";

/* The Zeen travel app frame. Same agency, membership and usage data as the Umrah dashboard, scoped to the signed-in owner;
   an Umrah agency opened here is sent to its own dashboard. */

export default async function ZeenLayout({ children, params }: { children: React.ReactNode; params: Promise<{ agencyId: string }> }) {
  const session = await auth();
  if (!session?.user?.id) notFound();
  const { agencyId } = await params;
  const agency = await getOwnedAgency(agencyId, session.user.id);
  if (!agency) notFound();
  if (asVertical(agency.vertical) !== "travel") redirect(`/whatsapp-umrah/${agencyId}`);

  const [needsYou, unanswered, usage, members] = await Promise.all([
    countWaitingConversations(agencyId),
    countOpenUnanswered(agencyId),
    getUsageSummary(agencyId),
    db.waMembership.findMany({ where: { agencyId }, orderBy: { createdAt: "asc" }, select: { userId: true, role: true, user: { select: { name: true, email: true } } } }),
  ]);
  const mine = members.find((m) => m.userId === session.user.id);
  const connected = agency.whatsapp?.status === "CONNECTED";

  return (
    <Shell
      sidebar={{
        base: `/zeen/${agencyId}`,
        agencyName: agency.name,
        status: shellStatus({ status: agency.status, agentPausedAt: agency.agentPausedAt, connected }),
        phone: connected ? (agency.whatsapp?.displayPhoneNumber ?? null) : null,
        needsYou,
        unanswered,
        usage: { used: usage.used, cap: usage.cap },
        team: members.map((m) => ({ initial: initialOf(m.user.name, m.user.email) })),
        me: { name: session.user.name || session.user.email || "Account", role: teamRole(mine?.role), teamSize: members.length },
      }}
    >
      {needsTerms(agency) ? <TermsGate agencyId={agencyId} /> : children}
    </Shell>
  );
}
