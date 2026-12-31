"use client";

import { useRouter } from "next/navigation";
import { TabPanel, Tabs, ZIcon, useTabsId, type TabDef } from "@/components/zeen";
import type { ReactNode } from "react";
import type { KbTab } from "@/lib/zeen/kb/tabs";
import { useT } from "@/components/wa/i18n";

/** The seven Knowledge base tabs. The chosen tab is in the address (?tab=), so a link or a refresh lands on the same tab. */
export function KbTabs({ agencyId, tab, counts, children }: { agencyId: string; tab: KbTab; counts: { trips: number; packages: number; custom: string; faqs: number; info: number; unanswered: number }; children: ReactNode }) {
  const t = useT();
  const router = useRouter();
  const idBase = useTabsId();
  const icon = (n: Parameters<typeof ZIcon>[0]["name"]) => <ZIcon name={n} size={15} />;
  const tabs: TabDef[] = [
    { id: "trips", label: "Trips", icon: icon("send"), count: counts.trips },
    { id: "packages", label: "Packages", icon: icon("people"), count: counts.packages },
    { id: "custom", label: "Custom trips", icon: icon("globe"), count: counts.custom },
    { id: "faqs", label: "FAQs & policies", icon: icon("help"), count: counts.faqs },
    { id: "info", label: "General info", icon: icon("doc"), count: counts.info },
    { id: "unanswered", label: "Unanswered", icon: icon("sparkle"), count: counts.unanswered, alert: true },
    { id: "import", label: "Import", icon: icon("upload") },
  ];
  return (
    <>
      <Tabs idBase={idBase} aria-label={t("Knowledge base")} tabs={tabs} value={tab} onChange={(id) => router.replace(`/zeen/${agencyId}/kb?tab=${id}`, { scroll: false })} className="mb-5" />
      <TabPanel idBase={idBase} id={tab}>
        {children}
      </TabPanel>
    </>
  );
}
