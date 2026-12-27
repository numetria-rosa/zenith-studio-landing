import { revalidatePath } from "next/cache";
import { notFound, redirect } from "next/navigation";
import { requireAdmin } from "@/lib/admin";
import { db } from "@/lib/db";
import { syncDelivery } from "@/lib/outreach-delivery";
import { agenciesToFollowUp, funnelByMarket, linkedinPosts, marketLabel, REAL_VISITS, type AgencyRow, type MarketRow } from "@/lib/outreach-funnel";
import { HqTopbar } from "../HqTopbar";
import { Kpi } from "../Kpi";
import { Toast } from "../Toast";
import { SyncButton } from "./SyncButton";

/* The cold emails (Zeen and Umrah), per market: sent, arrived, replied, who did something on the page. Below it, the named
   agencies to follow up first. The email side comes from OutreachContact (delivery filled in by lib/outreach-delivery.ts, daily and on the
   button), the website side from DemoHit without the owner's own visits. */
const DAYS = 60;
const daysAgo = (n: number) => new Date(Date.now() - n * 86400000);

const when = (d: Date) => d.toISOString().slice(0, 16).replace("T", " ");

const COLUMNS: [string, (r: MarketRow) => number][] = [
  ["Agencies", (r) => r.agencies],
  ["Emailed", (r) => r.emailed],
  ["Scheduled", (r) => r.scheduled],
  ["Arrived", (r) => r.delivered],
  ["Bounced", (r) => r.bounced],
  ["Replied", (r) => r.replied],
  ["Opened link", (r) => r.openedAgencies],
  ["Did something", (r) => r.engagedAgencies],
  ["Get started", (r) => r.startClicks],
  ["Checkout", (r) => r.checkoutClicks],
];

function AgencyTable({ rows }: { rows: AgencyRow[] }) {
  return (
    <div className="tbl-wrap">
      <table className="tbl">
        <thead>
          <tr>
            <th>Agency</th>
            <th>Market</th>
            <th>What they did</th>
            <th>Last activity (UTC)</th>
            <th>Status</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((a) => (
            <tr key={a.code}>
              <td>
                <b>{a.name}</b>
              </td>
              <td>{marketLabel(a.market)}</td>
              <td>{a.did.join(", ")}</td>
              <td className="muted">{when(a.lastAt)}</td>
              <td>{a.suppressed ? "Do not contact" : a.replied ? "Replied" : "Follow up"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default async function HqOutreachFunnelPage() {
  const admin = await requireAdmin();
  if (!admin) notFound();

  const [contacts, hits] = await Promise.all([
    db.outreachContact.findMany({ select: { code: true, name: true, market: true, status: true, emailedAt: true, repliedAt: true, suppressed: true } }),
    db.demoHit.findMany({ where: { createdAt: { gte: daysAgo(DAYS) }, ...REAL_VISITS }, select: { kind: true, target: true, contact: true, utmCampaign: true, createdAt: true }, take: 50000 }),
  ]);
  const rows = funnelByMarket(contacts, hits);
  const agencies = agenciesToFollowUp(contacts, hits);
  const people = agencies.filter((a) => a.person);
  const maybeScanners = agencies.filter((a) => !a.person);
  const posts = linkedinPosts(hits);
  const sum = (f: (r: MarketRow) => number, only = "") => rows.filter((r) => r.market.startsWith(only)).reduce((n, r) => n + f(r), 0);
  const zeen = (f: (r: MarketRow) => number) => sum(f, "zeen-");
  const unknown = zeen((r) => r.emailed - r.delivered - r.bounced);

  async function update() {
    "use server";
    if (!(await requireAdmin())) return;
    let msg: string;
    try {
      const { read, changed } = await syncDelivery();
      msg = `Checked ${read} emails in Resend, ${changed} updated`;
    } catch (err) {
      msg = `Resend could not be read: ${err instanceof Error ? err.message : "try again"}`;
    }
    revalidatePath("/admin/outreach-funnel");
    redirect(`/admin/outreach-funnel?flash=${encodeURIComponent(msg)}`);
  }

  return (
    <>
      <Toast />
      <HqTopbar
        title="Outreach"
        subtitle={`Cold emails, with website activity from the last ${DAYS} days. Your own visits (Tunisia, or a browser signed in here) and test links are left out.`}
        action={
          <form action={update}>
            <SyncButton />
          </form>
        }
      />
      <div className="kpis">
        <Kpi label="Zeen, agencies emailed" value={zeen((r) => r.emailed)} sub={`${zeen((r) => r.scheduled)} more scheduled`} numeric={false} />
        <Kpi label="Zeen, emails that arrived" value={zeen((r) => r.delivered)} sub={`${zeen((r) => r.bounced)} bounced${unknown ? `, ${unknown} without a report` : ""}`} numeric={false} />
        <Kpi label="Zeen, replies" value={zeen((r) => r.replied)} sub="from the first email or a follow-up" numeric={false} />
        <Kpi href="#follow" label="Zeen, really looked" value={people.filter((a) => a.market.startsWith("zeen-")).length} sub="agencies where a person did something" numeric={false} />
      </div>

      <section className="card pad" id="follow">
        <h2 style={{ margin: "0 0 4px", fontSize: 16 }}>Agencies to follow up first</h2>
        <p className="muted" style={{ margin: "0 0 12px" }}>
          They used their own link and stayed, played the walkthrough or clicked a button. The most interested come first.
        </p>
        {people.length ? <AgencyTable rows={people} /> : <div className="empty" style={{ border: "none" }}><b>Nobody yet</b>An agency appears here when a person there does something on the page.</div>}
        {maybeScanners.length > 0 && (
          <details style={{ marginTop: 14 }}>
            <summary className="link" style={{ cursor: "pointer" }}>
              {maybeScanners.length} more only opened or scrolled the page
            </summary>
            <p className="muted" style={{ margin: "10px 0 12px" }}>Often this is the agency&apos;s email security checking the link, not a person, so don&apos;t count on them being interested.</p>
            <AgencyTable rows={maybeScanners} />
          </details>
        )}
      </section>

      <section className="card pad" style={{ marginTop: 16 }}>
        <h2 style={{ margin: "0 0 12px", fontSize: 16 }}>By market</h2>
        <div className="tbl-wrap">
          <table className="tbl">
            <thead>
              <tr>
                <th>Market</th>
                {COLUMNS.map(([name]) => (
                  <th key={name}>{name}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.market}>
                  <td style={{ whiteSpace: "nowrap" }}>
                    <b>{marketLabel(r.market)}</b>
                  </td>
                  {COLUMNS.map(([name, f]) => (
                    <td key={name}>{f(r)}</td>
                  ))}
                </tr>
              ))}
              {rows.length > 1 && (
                <tr>
                  <td>
                    <b>All</b>
                  </td>
                  {COLUMNS.map(([name, f]) => (
                    <td key={name}>{sum(f)}</td>
                  ))}
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <p className="muted" style={{ fontSize: 13, marginTop: 12 }}>
          Arrived and bounced come from Resend, once a day or with the button. Emails sent from Zoho have no report. Agencies emailed before 17 November have links without a code, so they cannot be named.
        </p>
      </section>

      <section className="card pad" style={{ marginTop: 16 }}>
        <h2 style={{ margin: "0 0 4px", fontSize: 16 }}>LinkedIn posts</h2>
        <p className="muted" style={{ margin: "0 0 12px" }}>
          Visits to Zeen&apos;s page from each LinkedIn post. Your own visits, link previews and known bots are not counted.
        </p>
        <div className="tbl-wrap">
          <table className="tbl">
            <thead>
              <tr>
                <th>Post</th>
                <th>Page views</th>
                <th>Did something</th>
                <th>Get started</th>
                <th>Checkout clicks</th>
                <th>Last visit (UTC)</th>
              </tr>
            </thead>
            <tbody>
              {posts.length === 0 && (
                <tr>
                  <td colSpan={6}>
                    <div className="empty" style={{ border: "none" }}>
                      <b>No visits from LinkedIn posts yet</b>
                    </div>
                  </td>
                </tr>
              )}
              {posts.map((r) => (
                <tr key={r.post}>
                  <td>
                    <b>{r.post}</b>
                  </td>
                  <td>{r.views}</td>
                  <td>{r.engaged}</td>
                  <td>{r.startClicks}</td>
                  <td>{r.checkoutClicks}</td>
                  <td className="muted">{when(r.lastAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}
