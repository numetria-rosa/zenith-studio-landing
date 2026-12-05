import Link from "next/link";
import { Card, MonoLabel, ZIcon, cx } from "@/components/zeen";
import { getT } from "@/lib/whatsapp-umrah/ui-lang-server";

export type RailData = { tone: string; languages: string; hours: string; handoff: string; counts: { label: string; value: number; amber?: boolean }[] };

const Row = ({ label, children }: { label: string; children: React.ReactNode }) => (
  <div className="flex justify-between gap-3 border-t border-[rgba(255,255,255,0.06)] py-[10px] text-[14px]">
    <span className="text-mist">{label}</span>
    <span className="text-right">{children}</span>
  </div>
);
const LINK = "mb-[10px] mt-2 inline-block text-[13.5px] text-cyan-text no-underline";

/** The column beside the test chat: how Zeen is set up, and what she can answer from. */
export async function SetupRail({ base, data }: { base: string; data: RailData }) {
  const t = await getT();
  return (
    <>
      <Card className="px-5 pb-2 pt-[18px]">
        <MonoLabel className="mb-[6px]">{t("Zeen’s setup")}</MonoLabel>
        <Row label={t("Tone")}>{data.tone}</Row>
        <Row label={t("Languages")}>{data.languages}</Row>
        <Row label={t("Hours")}>{data.hours}</Row>
        <Row label={t("Hands off when")}>{data.handoff}</Row>
        <Link href={`${base}/settings`} className={LINK}>{t("Change in Settings →")}</Link>
      </Card>
      <Card className="px-5 pb-2 pt-[18px]">
        <MonoLabel className="mb-[6px]">{t("Answers from")}</MonoLabel>
        {data.counts.map((c) => <Row key={c.label} label={c.label}><span className={cx(c.amber && c.value > 0 && "text-amber")}>{c.value}</span></Row>)}
        <Link href={`${base}/kb`} className={LINK}>{t("Open knowledge base →")}</Link>
      </Card>
      <div className="flex gap-3 rounded-[18px] border border-[rgba(199,176,255,0.25)] bg-[rgba(139,92,246,0.08)] p-4 text-[13.5px] leading-[1.5] text-soft">
        <ZIcon name="info" size={18} className="shrink-0 text-[#C7B0FF]" />
        <span>{t("When Zeen doesn’t know, she never guesses. The question lands in Knowledge base › Unanswered for you to fill in.")}</span>
      </div>
    </>
  );
}
