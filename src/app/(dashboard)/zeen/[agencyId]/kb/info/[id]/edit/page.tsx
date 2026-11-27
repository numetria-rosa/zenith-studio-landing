import { requireTravelPage } from "@/lib/zeen/access";
import { notFound } from "next/navigation";
import { cleanInfo } from "@/lib/zeen/kb/info";
import { getDoc } from "@/lib/zeen/kb/store";
import { InfoEditor } from "../../InfoEditor";
import { infoContext } from "../../loader";

export const metadata = { title: "Edit general info" };

export default async function EditInfoPage({ params }: { params: Promise<{ agencyId: string; id: string }> }) {
  const { agencyId, id } = await params;
  await requireTravelPage(agencyId);
  const [doc, ctx] = await Promise.all([getDoc(agencyId, id, "INFO"), infoContext(agencyId, id)]);
  if (!doc) notFound();
  return <InfoEditor agencyId={agencyId} initial={{ id: doc.id, status: doc.status, fields: cleanInfo(doc.fields) }} {...ctx} />;
}
