import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/admin";
import { sendBusinessReply, updateBusinessRequest } from "@/lib/hq/actions";
import { listBusinessRequests } from "@/lib/hq/zeen";
import { BUSINESS_STATUSES, dueLabel, isOpenRequest, replyDueAt, replySubject, replyText, type BusinessStatus } from "@/lib/zeen/business-desk";
import { HqTopbar } from "../HqTopbar";
import { Toast } from "../Toast";
import { ReplyForm } from "./ReplyForm";

/* The requests from Zeen's public page, answered from here: the page promises a reply within 1 business day. */
const PILL: Record<BusinessStatus, string> = { NEW: "p-wait", CONTACTED: "p-run", DEMO_SENT: "p-run", WON: "p-ok", LOST: "p-idle" };
const when = (d: Date) => d.toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Africa/Tunis" });

export default async function HqZeenBusinessPage({ searchParams }: { searchParams: Promise<{ show?: string; id?: string }> }) {
  if (!(await requireAdmin())) notFound();
  const { show, id } = await searchParams;
  const closed = show === "closed";
  const now = new Date();
  const all = await listBusinessRequests();
  const list = all.filter((r) => isOpenRequest(r) !== closed);
  // Unanswered first, the longest wait on top; the rest stay newest first.
  if (!closed) list.sort((a, b) => Number(b.status === "NEW") - Number(a.status === "NEW") || (a.status === "NEW" ? a.createdAt.getTime() - b.createdAt.getTime() : 0));
  const current = (id ? all.find((r) => r.id === id) : null) ?? list[0] ?? null;

  async function save(formData: FormData): Promise<void> {
    "use server";
    const requestId = String(formData.get("requestId"));
    const status = formData.get("status");
    const note = formData.get("note");
    await updateBusinessRequest(requestId, { ...(status !== null && { status: String(status) }), ...(note !== null && { note: String(note) }) });
    revalidatePath("/admin", "layout");
    redirect(`/admin/zeen-business?id=${requestId}&flash=${encodeURIComponent("Saved")}`);
  }

  async function send(requestId: string, subject: string, body: string): Promise<string | null> {
    "use server";
    const problem = await sendBusinessReply(requestId, subject, body);
    if (!problem) revalidatePath("/admin", "layout");
    return problem;
  }

  return (
    <>
      <HqTopbar title="Zeen Business" subtitle="Requests from Zeen's page. Each agency was promised a reply within 1 business day. Times are Tunisia time." />
      <div className="bar2">
        <div className="seg" role="group" aria-label="Show">
          <Link href="/admin/zeen-business" aria-pressed={!closed}>Open {all.filter(isOpenRequest).length}</Link>
          <Link href="/admin/zeen-business?show=closed" aria-pressed={closed}>Won or lost {all.filter((r) => !isOpenRequest(r)).length}</Link>
        </div>
      </div>
      {!current ? (
        <div className="empty">
          <b>No requests{closed ? " here" : " waiting"}</b>
          {closed ? "The ones you mark as won or lost are kept here." : "They arrive here, and by email, when an agency fills in the form on Zeen's page."}
        </div>
      ) : (
        <div className="rq">
          <div>
            {list.map((r) => {
              const due = dueLabel(replyDueAt(r.createdAt), now);
              return (
                <Link key={r.id} href={`/admin/zeen-business?id=${r.id}${closed ? "&show=closed" : ""}`} className="rqi" aria-current={current.id === r.id}>
                  <div className="t">
                    <b>{r.agencyName}</b>
                    <span className={`pill ${r.status === "NEW" && due.late ? "p-bad" : PILL[r.status as BusinessStatus]}`} style={{ fontSize: 12 }}>
                      <i />
                      {r.status === "NEW" ? due.text : BUSINESS_STATUSES[r.status as BusinessStatus]}
                    </span>
                  </div>
                  <p>{r.name} · {when(r.createdAt)}</p>
                </Link>
              );
            })}
          </div>

          <section className="card pad">
            <div className="ctop">
              <h2>{current.agencyName}</h2>
              {/* Never name a field "id" here: form.id then returns that field and React drops the clicked button's value. */}
              <form action={save} className="seg sm" role="group" aria-label="Status">
                <input type="hidden" name="requestId" value={current.id} />
                {Object.entries(BUSINESS_STATUSES).map(([key, label]) => (
                  <button key={key} type="submit" name="status" value={key} aria-pressed={current.status === key}>
                    {label}
                  </button>
                ))}
              </form>
            </div>
            {[
              ["Contact", current.name],
              ["Email", current.email],
              ["Website", current.website || "Not given"],
              ["Team", current.teamSize],
              ["Trips", current.trips],
              ["WhatsApp", current.whatsapp],
              ["Wants to pay", current.billing],
              ["Sent", when(current.createdAt)],
              ["First reply", current.contactedAt ? when(current.contactedAt) : `Due by ${when(replyDueAt(current.createdAt))}`],
              ...(current.contact ? [["Came from your email", `Code ${current.contact}`]] : []),
            ].map(([k, v]) => (
              <div className="tr" key={k}>
                <b>{k}</b>
                <span>{v}</span>
              </div>
            ))}
            <form action={save} className="form" style={{ marginTop: 18 }} key={`note-${current.id}`}>
              <input type="hidden" name="requestId" value={current.id} />
              <label className="eyebrow" htmlFor="note">Your notes, only you see them</label>
              <textarea id="note" name="note" className="ta" rows={3} maxLength={4000} defaultValue={current.note} />
              <button className="btn" type="submit" style={{ alignSelf: "flex-start" }}>Save notes</button>
            </form>
            <ReplyForm key={current.id} id={current.id} to={current.email} subject={replySubject(current)} body={replyText(current)} send={send} />
          </section>
        </div>
      )}
      <Toast />
    </>
  );
}
