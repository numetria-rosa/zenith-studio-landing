import { notFound } from "next/navigation";
import { GlassButton, PageHeader, PrimaryButton, ZIcon } from "@/components/zeen";
import { Shell } from "@/components/zeen/shell/Shell";

export const metadata = { title: "Zeen travel shell (development only)", robots: { index: false, follow: false } };

/** The shell with the design's sample numbers, for checking against TtToday. Development only: it does not exist in production. */
export default function ZeenDevShellPage() {
  if (process.env.NODE_ENV === "production") notFound();
  return (
    <Shell
      sidebar={{
        base: "/zeen-dev/shell",
        agencyName: "Bluewave Travel",
        status: { color: "#3DDC97", text: "{agent} is live" },
        phone: "+44 [number]",
        needsYou: 3,
        unanswered: 7,
        usage: { used: 412, cap: 2000 },
        team: [{ initial: "S" }, { initial: "J" }, { initial: "M" }],
        me: { name: "Sarah Collins", role: "Owner", teamSize: 3 },
      }}
    >
      <PageHeader
        title="Good morning, Sarah"
        subtitle={
          <>
            Zeen handled <b className="text-frost">23 chats</b> overnight. <b className="text-amber">5 things</b> need you today.
          </>
        }
        actions={
          <>
            <GlassButton>
              <ZIcon name="chat" size={16} className="text-soft" />
              Test Zeen
            </GlassButton>
            <PrimaryButton>
              <ZIcon name="inbox" size={16} strokeWidth={2} />
              Open inbox
            </PrimaryButton>
          </>
        }
      />
    </Shell>
  );
}
