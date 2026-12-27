import { revalidatePath } from "next/cache";
import { notFound } from "next/navigation";
import { requireAdmin } from "@/lib/admin";
import { getHqClients, listSupportRequestsForHq, attentionQueue } from "@/lib/hq";
import { switchTestData } from "@/lib/hq/actions";
import { showTestData } from "@/lib/hq/test-data";
import { getZeenAgencies, listBusinessRequests, zeenAttention } from "@/lib/hq/zeen";
import { HqSidebar, SectionTabs, type Badges } from "./HqSidebar";
import "./hq.css";
import { wordmark } from "@/lib/fonts";

/* Zenith HQ - the owner-only business command center, replacing the
   previous plain-Tailwind /admin shell with the same Obsidian dark-glass
   system the client dashboard uses (src/app/admin/(dashboard)/hq.css,
   ported from halo/zenith-hq-admin/src/styles/*.css, scoped under .zhq
   instead of :root so it can't leak into the rest of the site - see that
   file's own header comment).

   Security: independently re-checks requireAdmin() here on top of every
   page's own check (defense in depth), same pattern the previous layout
   used. Every action in lib/hq/actions.ts re-checks it a third time. */
export default async function HqLayout({ children }: { children: React.ReactNode }) {
  const admin = await requireAdmin();
  if (!admin) notFound();

  const [clients, requests, agencies, business, tests] = await Promise.all([getHqClients(), listSupportRequestsForHq(), getZeenAgencies(), listBusinessRequests(), showTestData()]);
  const openRequests = requests.filter((r) => r.status !== "RESOLVED" && r.status !== "CLOSED");
  const queue = attentionQueue(
    clients,
    openRequests
      .filter((r) => r.status === "OPEN")
      .map((r) => ({ id: r.id, clientId: r.projectId ?? "", clientName: r.project?.title ?? r.user.name ?? r.user.email, title: r.subject, ageLabel: "" })),
    new Date()
  );

  const zeen = zeenAttention(agencies, business, new Date());

  async function toggleTests(): Promise<void> {
    "use server";
    await switchTestData(!(await showTestData()));
    revalidatePath("/admin", "layout");
  }

  const badges: Badges = {
    "/admin": { n: queue.length + zeen.length },
    "/admin/zeen": { n: zeen.filter((i) => i.href === "/admin/zeen").length },
    "/admin/zeen-business": { n: business.filter((r) => r.status === "NEW").length },
    "/admin/onboarding": { n: clients.filter((c) => c.status === "setup").length, tone: "cyan" },
    "/admin/requests": { n: openRequests.length },
  };

  const ownerName = admin.user?.name?.split(" ")[0] || "Owner";

  return (
    <div className={`zhq ${wordmark.variable}`}>
      <div className="app">
        <HqSidebar badges={badges} ownerName={ownerName} testsShown={tests} toggleTests={toggleTests} />
        <main className="main">
          <div className="view">
            <SectionTabs badges={badges} />
            {children}
          </div>
        </main>
      </div>
    </div>
  );
}
