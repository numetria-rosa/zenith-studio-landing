import { requireTravelPage } from "@/lib/zeen/access";
import { notFound } from "next/navigation";
import { editorContext, getDoc } from "@/lib/zeen/kb/store";
import { cleanTrip } from "@/lib/zeen/kb/trip";
import { TripEditor } from "../../TripEditor";

export const metadata = { title: "Edit trip" };

export default async function EditTripPage({ params }: { params: Promise<{ agencyId: string; id: string }> }) {
  const { agencyId, id } = await params;
  await requireTravelPage(agencyId);
  const [doc, ctx] = await Promise.all([getDoc(agencyId, id, "TRIP"), editorContext(agencyId)]);
  if (!doc) notFound();
  return <TripEditor agencyId={agencyId} initial={{ id: doc.id, status: doc.status, fields: cleanTrip(doc.fields) }} {...ctx} />;
}
