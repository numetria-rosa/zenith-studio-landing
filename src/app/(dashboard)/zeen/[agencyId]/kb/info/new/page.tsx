import { requireTravelPage } from "@/lib/zeen/access";
import { emptyInfo, INFO_TYPES, type InfoType } from "@/lib/zeen/kb/info";
import { InfoEditor } from "../InfoEditor";
import { infoContext } from "../loader";

export const metadata = { title: "Add general info" };

export default async function NewInfoPage({ params, searchParams }: { params: Promise<{ agencyId: string }>; searchParams: Promise<{ type?: string }> }) {
  const { agencyId } = await params;
  await requireTravelPage(agencyId);
  const { type } = await searchParams;
  const t = (INFO_TYPES as readonly string[]).includes(type ?? "") ? (type as InfoType) : "other";
  return <InfoEditor agencyId={agencyId} initial={{ id: null, status: null, fields: emptyInfo(t) }} {...(await infoContext(agencyId))} />;
}
