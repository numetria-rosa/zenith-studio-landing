import { db } from "@/lib/db";
import { cleanFaq } from "@/lib/zeen/kb/faq";
import { listDocs } from "@/lib/zeen/kb/store";

/** What the FAQ editor needs besides the FAQ: the agency name, the trips and packages an FAQ can be limited to, and the other FAQs (for the similar-question hint). */
export async function faqContext(agencyId: string, fromId?: string) {
  const [agency, trips, packages, faqs, from] = await Promise.all([
    db.waAgency.findUnique({ where: { id: agencyId }, select: { name: true } }),
    listDocs(agencyId, "TRIP"),
    listDocs(agencyId, "GROUP_PACKAGE"),
    listDocs(agencyId, "FAQ"),
    fromId ? db.waUnansweredQuestion.findFirst({ where: { id: fromId, agencyId, status: "OPEN" }, select: { id: true, question: true, count: true } }) : null,
  ]);
  return {
    agencyName: agency?.name ?? "",
    agentName: "Zeen",
    choices: [...trips, ...packages].map((d) => ({ id: d.id, title: d.title })),
    others: faqs.map((d) => ({ id: d.id, question: cleanFaq(d.fields).question || d.title })),
    from,
  };
}
