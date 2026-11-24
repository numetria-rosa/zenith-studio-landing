"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { logWaAuditEvent } from "@/lib/whatsapp-umrah/audit";
import { getOwnedAgency } from "@/lib/whatsapp-umrah/dashboard-data";
import { TERMS_VERSION, allAccepted } from "@/lib/whatsapp-umrah/terms";

/** The owner ticks every statement in TERMS_ITEMS; the time, who and which version are stored and audit logged (same record as the Umrah product). */
export async function acceptTermsAction(agencyId: string, formData: FormData): Promise<void> {
  const session = await auth();
  if (!session?.user?.id) redirect("/sign-in");
  const agency = await getOwnedAgency(agencyId, session.user.id);
  if (!agency) throw new Error("not_found");
  if (!allAccepted(formData.getAll("accept").map(String))) throw new Error("Tick every box to continue.");
  await db.waAgency.update({ where: { id: agency.id }, data: { termsAcceptedAt: new Date(), termsAcceptedById: session.user.id, termsVersion: TERMS_VERSION } });
  await logWaAuditEvent(agency.id, session.user.id, "terms_accepted", { version: TERMS_VERSION });
  revalidatePath(`/zeen/${agencyId}`, "layout");
}
