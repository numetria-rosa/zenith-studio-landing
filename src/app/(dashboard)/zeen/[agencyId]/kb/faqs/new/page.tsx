import { requireTravelPage } from "@/lib/zeen/access";
import { cleanFaq, emptyFaq } from "@/lib/zeen/kb/faq";
import { FaqEditor } from "../FaqEditor";
import { faqContext } from "../loader";

export const metadata = { title: "Add an FAQ" };

export default async function NewFaqPage({ params, searchParams }: { params: Promise<{ agencyId: string }>; searchParams: Promise<{ from?: string; q?: string }> }) {
  const { agencyId } = await params;
  await requireTravelPage(agencyId);
  const { from } = await searchParams;
  const ctx = await faqContext(agencyId, from);
  return <FaqEditor agencyId={agencyId} initial={{ id: null, status: null, fields: ctx.from ? cleanFaq({ question: ctx.from.question }) : emptyFaq() }} {...ctx} />;
}
