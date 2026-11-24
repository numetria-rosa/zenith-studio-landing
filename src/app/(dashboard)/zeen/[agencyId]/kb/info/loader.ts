import { db } from "@/lib/db";
import { featureVotes, listDocs } from "@/lib/zeen/kb/store";
import { cleanTrip } from "@/lib/zeen/kb/trip";

const place = (d: string) => d.split(",").map((x) => x.trim()).filter(Boolean);

/** What the info editor needs besides the card: the agency name, the destinations of its trips, the trips that point at this card, and the attachment vote. */
export async function infoContext(agencyId: string, infoId?: string) {
  const [agency, trips, votes] = await Promise.all([db.waAgency.findUnique({ where: { id: agencyId }, select: { name: true } }), listDocs(agencyId, "TRIP"), featureVotes(agencyId)]);
  const fields = trips.map((t) => ({ title: t.title, f: cleanTrip(t.fields) }));
  return {
    agencyName: agency?.name ?? "",
    agentName: "Zeen",
    destinations: [...new Set(fields.flatMap((t) => place(t.f.destination)))],
    usedBy: infoId ? fields.filter((t) => t.f.visaRef === infoId).map((t) => ({ title: t.title, kind: "TRIP" })) : [],
    attachmentVote: votes.pdf_attachments ?? null,
  };
}
