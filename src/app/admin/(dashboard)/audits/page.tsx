import Link from "next/link";
import { notFound } from "next/navigation";
import { requireAdmin } from "@/lib/admin";
import { db } from "@/lib/db";
import { showTestData } from "@/lib/hq/test-data";

/* Owner-facing list of free-audit intake submissions (Slice 3), each linking
   to the real per-audit review workspace at /admin/audits/[id] (Slice 4).
   Matches admin/service-requests and admin/service-catalog's own pattern
   exactly: requireAdmin() -> 404 (not a redirect) for non-admins, since the
   route's existence isn't something to confirm to a logged-in-but-not-you
   visitor. */
export default async function AdminAuditsPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string }>;
}) {
  const admin = await requireAdmin();
  if (!admin) notFound();

  const { status } = await searchParams;
  // Comma-separated status filter, e.g. ?status=SUBMITTED,IN_REVIEW - added
  // additively for the /admin dashboard's pipeline links (Slice 2). No
  // param at all keeps the original unfiltered list.
  const statusList = status
    ? status
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean)
    : [];

  const audits = await db.auditRequest.findMany({
    where: { ...((await showTestData()) ? {} : { isTest: false }), ...(statusList.length ? { status: { in: statusList as never[] } } : {}) },
    orderBy: { createdAt: "desc" },
  });

  const STATUS_LABELS: Record<string, string> = {
    SUBMITTED: "Submitted",
    IN_REVIEW: "In review",
    PROPOSAL_SENT: "Proposal sent",
    ACCEPTED: "Accepted",
    DECLINED: "Declined",
  };

  return (
    <div className="mx-auto max-w-5xl">
        <h1 className="text-2xl font-semibold">Audit requests</h1>
        <p className="mt-1 text-sm text-white/50">
          {audits.length} {statusList.length ? "matching filter" : "total"}, newest first.
          {statusList.length > 0 && (
            <>
              {" "}
              <Link href="/admin/audits" className="underline hover:text-white">
                Clear filter
              </Link>
            </>
          )}
        </p>

        <div className="mt-8 flex flex-col gap-4">
          {audits.length === 0 && <p className="text-sm text-white/50">No audit requests yet.</p>}

          {audits.map((a) => (
            <Link
              key={a.id}
              href={`/admin/audits/${a.id}`}
              className="block rounded-2xl border border-white/10 bg-white/[0.04] p-6 transition hover:border-white/25 hover:bg-white/[0.06]"
            >
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <div>
                  <h2 className="text-lg font-semibold">{a.companyName || "(no company given)"}</h2>
                  <p className="text-sm text-white/50">
                    {a.name || "(no name)"} · {a.email}
                  </p>
                </div>
                <span className="text-xs text-white/40">
                  {STATUS_LABELS[a.status] ?? a.status} · Submitted {a.createdAt.toISOString().slice(0, 10)}
                </span>
              </div>
            </Link>
          ))}
        </div>
      </div>
  );
}
