import { emptyPackage } from "@/lib/zeen/kb/package";
import { PackageEditor } from "../PackageEditor";
import { packageContext } from "../loader";

export const metadata = { title: "New package" };

export default async function NewPackagePage({ params }: { params: Promise<{ agencyId: string }> }) {
  const { agencyId } = await params;
  return <PackageEditor agencyId={agencyId} initial={{ id: null, status: null, fields: emptyPackage() }} {...(await packageContext(agencyId))} />;
}
