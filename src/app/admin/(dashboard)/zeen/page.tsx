import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/admin";
import { db } from "@/lib/db";
import { USD_TO_GBP } from "@/lib/whatsapp-umrah/economics";
import { setAgencyTest } from "@/lib/hq/actions";
import { getZeenAgencies, listBusinessRequests, zeenAttention, type ZeenState } from "@/lib/hq/zeen";
import { isOpenRequest } from "@/lib/zeen/business-desk";
import { HqTopbar } from "../HqTopbar";
import { Kpi } from "../Kpi";
import { AttentionQueue } from "../AttentionQueue";
import { Toast } from "../Toast";

const PILL: Record<ZeenState["key"], string> = { paying: "p-ok", trial: "p-run", trial_over: "p-wait", past_due: "p-bad", cancelled: "p-idle", unpaid: "p-idle" };
/* The "Would you use this?" votes on Zeen's coming-soon features. One current answer per agency and feature. */
const FEATURES: Record<string, string> = { website_import: "Import from a website", pdf_import: "Import from PDF brochures", pdf_attachments: "PDF attachments on info cards" };
const gbp = (n: number, d = 0) => `£${n.toLocaleString("en-GB", { minimumFractionDigits: d, maximumFractionDigits: d })}`;
const day = (d: Date) => d.toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "Africa/Tunis" });

export default async function HqZeenPage() {
  if (!(await requireAdmin())) notFound();
  const now = new Date();
  const [agencies, requests] = await Promise.all([getZeenAgencies(), listBusinessRequests()]);
  const votes = await db.waFeatureInterest.findMany({ where: { agencyId: { in: agencies.map((a) => a.id) } }, orderBy: { createdAt: "desc" }, include: { agency: { select: { name: true } } } });

  const paying = agencies.filter((a) => a.state.key === "paying");
  const trials = agencies.filter((a) => a.state.key === "trial");
  const worth = (list: typeof agencies) => list.reduce((n, a) => n + a.monthlyGbp, 0);
  const aiCost = agencies.reduce((n, a) => n + (a.usage.spendUsdCents / 100) * USD_TO_GBP, 0);

  async function testAction(formData: FormData): Promise<void> {
    "use server";
    const on = formData.get("on") === "1";
    await setAgencyTest(String(formData.get("agencyId")), on);
    revalidatePath("/admin", "layout");
    redirect(`/admin/zeen?flash=${encodeURIComponent(on ? "Marked as a test, hidden from the numbers" : "Counted as a real agency")}`);
  }

  return (
    <>
      <HqTopbar title="Zeen" subtitle="Every travel agency on Zeen: who pays, who is trying it, and where each one is stuck." />
      <div className="kpis">
        <Kpi label="Paying agencies" value={paying.length} sub={`about ${gbp(worth(paying))} a month`} numeric={false} />
        <Kpi label="In free trial" value={trials.length} sub={`about ${gbp(worth(trials))} a month if they all stay`} numeric={false} />
        <Kpi href="/admin/zeen-business" label="Zeen Business requests" value={requests.filter(isOpenRequest).length} sub={`${requests.filter((r) => r.status === "NEW").length} waiting for a reply`} need={requests.some((r) => r.status === "NEW")} numeric={false} />
        <Kpi label="AI cost this month" value={gbp(aiCost, 2)} sub="estimated, all agencies here" />
      </div>
      <div style={{ marginBottom: 22 }}>
        <AttentionQueue items={zeenAttention(agencies, requests, now)} />
      </div>
      <section className="card">
        <div className="tbl-wrap">
          <table className="tbl">
            <thead>
              <tr><th>Agency</th><th>Plan</th><th>AI replies this month</th><th>AI cost</th><th>Next step</th><th>Last customer</th><th><span className="sr">Actions</span></th></tr>
            </thead>
            <tbody>
              {agencies.length === 0 && (
                <tr><td colSpan={7} className="muted">No agencies yet. New signups appear here by themselves. Your own test agencies are hidden: the switch is at the bottom of the menu.</td></tr>
              )}
              {agencies.map((a) => (
                <tr key={a.id}>
                  <td><b>{a.name}</b>{a.isTest && <span className="muted"> (test)</span>}<span className="sm">{a.owner?.email ?? "no owner"} · {a.country} · since {day(a.createdAt)}</span></td>
                  <td><span className={`pill ${PILL[a.state.key]}`}><i />{a.state.label}</span><span className="sm">{a.planName}</span></td>
                  <td className="num">{a.usage.used.toLocaleString("en-GB")} of {a.usage.cap.toLocaleString("en-GB")}{a.usage.limit === "replies" && <span className="sm">all used, Zeen is paused</span>}</td>
                  <td className="num">{gbp((a.usage.spendUsdCents / 100) * USD_TO_GBP, 2)}<span className="sm">{a.usage.limit === "budget" ? "allowance used, Zeen is paused" : `of ${gbp((a.usage.budgetUsdCents / 100) * USD_TO_GBP, 2)}`}</span></td>
                  <td>{a.nextStep ?? "Live"}<span className="sm">{a.trips} of {a.catalogue} trips{a.phone ? ` · ${a.phone}` : ""}</span></td>
                  <td className="muted">{a.lastMessageAt ? day(a.lastMessageAt) : "none yet"}</td>
                  <td>
                    <form action={testAction}>
                      <input type="hidden" name="agencyId" value={a.id} />
                      <input type="hidden" name="on" value={a.isTest ? "0" : "1"} />
                      <button className="link" type="submit">{a.isTest ? "Not a test" : "Mark as test"}</button>
                    </form>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
      <p className="muted" style={{ fontSize: 13, margin: "12px 2px 22px" }}>
        Amounts are in pounds, before Whop&apos;s fee. To connect a number for an agency by hand, use <Link href="/admin/whatsapp-umrah" className="link">WhatsApp numbers</Link>.
      </p>
      <section className="card">
        <div className="tbl-wrap">
          <table className="tbl">
            <thead><tr><th>Coming soon feature</th><th>Would use it</th><th>Not for them</th><th>Who said yes</th></tr></thead>
            <tbody>
              {Object.entries(FEATURES).map(([key, label]) => {
                const yes = votes.filter((v) => v.feature === key && v.answer === "YES");
                return <tr key={key}><td>{label}</td><td>{yes.length}</td><td>{votes.filter((v) => v.feature === key && v.answer === "NO").length}</td><td className="muted">{yes.map((v) => v.agency.name).join(", ") || "nobody yet"}</td></tr>;
              })}
            </tbody>
          </table>
        </div>
      </section>
      <Toast />
    </>
  );
}
