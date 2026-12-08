import { Resend } from "resend";
import { db } from "@/lib/db";
import { businessAlertText, parseBusinessRequest } from "@/lib/zeen/business-request";

/* The Zeen Business request form on Zeen's public page: saved for the admin panel and emailed to hello@. */

// ponytail: one cap for everybody, per-IP limits if real requests ever get close to it.
const MAX_PER_HOUR = 20;

export async function POST(request: Request): Promise<Response> {
  const raw = await request.text();
  if (raw.length > 4000) return Response.json({ ok: false }, { status: 413 });
  let body: Record<string, unknown>;
  try {
    body = JSON.parse(raw) ?? {};
  } catch {
    return Response.json({ ok: false }, { status: 400 });
  }
  // A hidden field people never see: only a bot fills it in. Answer as if it worked.
  if (body.company_url) return Response.json({ ok: true });
  const r = parseBusinessRequest(body);
  if (!r) return Response.json({ ok: false }, { status: 400 });
  if ((await db.zeenBusinessRequest.count({ where: { createdAt: { gte: new Date(Date.now() - 3600000) } } })) >= MAX_PER_HOUR) {
    return Response.json({ ok: false }, { status: 429 });
  }
  await db.zeenBusinessRequest.create({ data: r });

  // Saved already, so a mail failure must not tell the agency to send it again.
  const key = process.env.RESEND_API_KEY;
  if (key) {
    const { error } = await new Resend(key).emails.send({
      from: "Zenith Studio <hello@zenith-studio.site>",
      to: "hello@zenith-studio.site",
      replyTo: r.email,
      subject: `Zeen Business request: ${r.agencyName}`,
      text: businessAlertText(r),
    });
    if (error) console.error("[zeen-business] email not sent:", error.message);
  }
  return Response.json({ ok: true });
}
