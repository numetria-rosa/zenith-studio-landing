import { requireTravelPage } from "@/lib/zeen/access";
import { notFound } from "next/navigation";
import { cleanFaq } from "@/lib/zeen/kb/faq";
import { getDoc } from "@/lib/zeen/kb/store";
import { FaqEditor } from "../../FaqEditor";
import { faqContext } from "../../loader";

export const metadata = { title: "Edit FAQ" };

export default async function EditFaqPage({ params }: { params: Promise<{ agencyId: string; id: string }> }) {
  const { agencyId, id } = await params;
  await requireTravelPage(agencyId);
  const [doc, ctx] = await Promise.all([getDoc(agencyId, id, "FAQ"), faqContext(agencyId)]);
  if (!doc) notFound();
  return <FaqEditor agencyId={agencyId} initial={{ id: doc.id, status: doc.status, fields: cleanFaq(doc.fields) }} {...ctx} />;
}
