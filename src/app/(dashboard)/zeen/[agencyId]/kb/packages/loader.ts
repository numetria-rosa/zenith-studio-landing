import { agencyCurrency, listDocs } from "@/lib/zeen/kb/store";
import { cleanTrip } from "@/lib/zeen/kb/trip";

/** What the package editor needs besides the package: the currency and the agency's trips (live or draft) it can be based on. */
export async function packageContext(agencyId: string) {
  const [currency, docs] = await Promise.all([agencyCurrency(agencyId), listDocs(agencyId, "TRIP")]);
  return { currency, trips: docs.map((d) => ({ id: d.id, title: d.title, fields: cleanTrip(d.fields) })) };
}
