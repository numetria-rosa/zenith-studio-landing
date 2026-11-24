import { PageHeader } from "@/components/zeen";
import { auth } from "@/lib/auth";
import { getT } from "@/lib/whatsapp-umrah/ui-lang-server";
import { firstName, greeting } from "@/lib/zeen/shell";

/* Today. The header is real; the queue, tiles and the overnight card arrive in the Inbox, Leads and Today step. */
export default async function TodayPage() {
  const [session, t] = await Promise.all([auth(), getT()]);
  return <PageHeader title={t("{greeting}, {name}", { greeting: t(greeting(new Date().getHours())), name: firstName(session?.user?.name, session?.user?.email) })} />;
}
