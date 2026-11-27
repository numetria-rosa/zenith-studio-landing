import { requireTravelPage } from "@/lib/zeen/access";
import { notFound } from "next/navigation";
import { cleanPackage } from "@/lib/zeen/kb/package";
import { getDoc } from "@/lib/zeen/kb/store";
import { PackageEditor } from "../../PackageEditor";
import { packageContext } from "../../loader";

export const metadata = { title: "Edit package" };

export default async function EditPackagePage({ params }: { params: Promise<{ agencyId: string; id: string }> }) {
  const { agencyId, id } = await params;
  await requireTravelPage(agencyId);
  const [doc, ctx] = await Promise.all([getDoc(agencyId, id, "GROUP_PACKAGE"), packageContext(agencyId)]);
  if (!doc) notFound();
  return <PackageEditor agencyId={agencyId} initial={{ id: doc.id, status: doc.status, fields: cleanPackage(doc.fields) }} {...ctx} />;
}
