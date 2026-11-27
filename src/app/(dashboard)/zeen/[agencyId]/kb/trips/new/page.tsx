import { requireTravelPage } from "@/lib/zeen/access";
import { editorContext } from "@/lib/zeen/kb/store";
import { emptyTrip } from "@/lib/zeen/kb/trip";
import { TripEditor } from "../TripEditor";

export const metadata = { title: "Add a trip" };

export default async function NewTripPage({ params }: { params: Promise<{ agencyId: string }> }) {
  const { agencyId } = await params;
  await requireTravelPage(agencyId);
  const ctx = await editorContext(agencyId);
  return <TripEditor agencyId={agencyId} initial={{ id: null, status: null, fields: emptyTrip() }} {...ctx} />;
}
