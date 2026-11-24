import { PageHeader } from "@/components/zeen";
import { auth } from "@/lib/auth";
import { firstName, greeting } from "@/lib/zeen/shell";

/* Today. The header is real; the queue, tiles and the overnight card arrive in the Inbox, Leads and Today step. */
export default async function TodayPage() {
  const session = await auth();
  return <PageHeader title={`${greeting(new Date().getHours())}, ${firstName(session?.user?.name, session?.user?.email)}`} />;
}
