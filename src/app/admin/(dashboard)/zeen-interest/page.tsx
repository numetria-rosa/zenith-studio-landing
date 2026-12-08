import { notFound } from "next/navigation";
import { requireAdmin } from "@/lib/admin";
import { db } from "@/lib/db";
import { HqTopbar } from "../HqTopbar";

/* The "Would you use this?" votes on Zeen's coming-soon features (website import, PDF import, PDF attachments on info cards).
   One current answer per agency and feature: an agency that takes its vote back (Undo) disappears from here. The agencies that
   said yes are listed so they can be emailed when the feature launches. */
const FEATURES: Record<string, string> = { website_import: "Import from a website", pdf_import: "Import from PDF brochures", pdf_attachments: "PDF attachments on info cards" };

export default async function HqZeenInterestPage() {
  const admin = await requireAdmin();
  if (!admin) notFound();

  const votes = await db.waFeatureInterest.findMany({ orderBy: { createdAt: "desc" }, take: 2000, include: { agency: { select: { name: true, country: true, memberships: { where: { role: "OWNER" }, take: 1, select: { user: { select: { email: true, name: true } } } } } } } });
  const business = await db.zeenBusinessRequest.findMany({ orderBy: { createdAt: "desc" }, take: 200 });
  const total = (f: string, a: string) => votes.filter((v) => v.feature === f && v.answer === a).length;
  const yes = votes.filter((v) => v.answer === "YES");

  return (
    <>
      <HqTopbar title="Zeen interest" subtitle="Zeen Business requests, and votes on the coming-soon features." />
      <section className="card" style={{ marginBottom: 16 }}>
        <h2 style={{ margin: "0 0 12px", fontSize: 16 }}>Zeen Business requests</h2>
        <div className="tbl-wrap">
          <table className="tbl">
            <thead>
              <tr><th>When (UTC)</th><th>Agency</th><th>Contact</th><th>Team</th><th>Trips</th><th>WhatsApp</th><th>Billing</th></tr>
            </thead>
            <tbody>
              {business.length === 0 && (
                <tr><td colSpan={7} className="muted">No requests yet. They come from the form on Zeen&apos;s public page.</td></tr>
              )}
              {business.map((r) => (
                <tr key={r.id}>
                  <td className="muted">{r.createdAt.toISOString().slice(0, 16).replace("T", " ")}</td>
                  <td>{r.agencyName}{r.website && <div className="muted">{r.website}</div>}</td>
                  <td>{r.name}<div><a href={`mailto:${r.email}`}>{r.email}</a></div></td>
                  <td>{r.teamSize}</td>
                  <td>{r.trips}</td>
                  <td>{r.whatsapp}</td>
                  <td>{r.billing}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
      <section className="card">
        <div className="tbl-wrap">
          <table className="tbl">
            <thead>
              <tr><th>Feature</th><th>Yes</th><th>Not for me</th></tr>
            </thead>
            <tbody>
              {Object.entries(FEATURES).map(([key, label]) => (
                <tr key={key}>
                  <td>{label}</td>
                  <td>{total(key, "YES")}</td>
                  <td>{total(key, "NO")}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
      <section className="card" style={{ marginTop: 16 }}>
        <div className="tbl-wrap">
          <table className="tbl">
            <thead>
              <tr><th>Said yes to</th><th>Agency</th><th>Owner</th><th>Country</th><th>When (UTC)</th></tr>
            </thead>
            <tbody>
              {yes.length === 0 && (
                <tr>
                  <td colSpan={5}>
                    <div className="empty" style={{ border: "none" }}>
                      <b>No yes votes yet</b>
                      They appear here as agencies answer on the Import tab and in the info editor.
                    </div>
                  </td>
                </tr>
              )}
              {yes.map((v) => {
                const owner = v.agency.memberships[0]?.user;
                return (
                  <tr key={v.id}>
                    <td>{FEATURES[v.feature] ?? v.feature}</td>
                    <td>{v.agency.name}</td>
                    <td className="muted">{owner ? `${owner.name ?? ""} ${owner.email}`.trim() : "no owner"}</td>
                    <td className="muted">{v.agency.country}</td>
                    <td className="muted">{v.createdAt.toISOString().slice(0, 16).replace("T", " ")}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}
