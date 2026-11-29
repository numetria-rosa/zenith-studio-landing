import { Pill, ZIcon } from "@/components/zeen";
import { Modal } from "@/components/wa/ConfirmDialog";
import { db } from "@/lib/db";
import { formatOccasionDates } from "@/lib/whatsapp-umrah/occasions";
import { zeenPlan } from "@/lib/zeen/plans";
import { withinCap } from "@/lib/whatsapp-umrah/entitlements";
import type { BusinessHours } from "@/lib/whatsapp-umrah/hours";
import { LANGUAGES, type Language } from "@/lib/whatsapp-umrah/agent/types";
import { resolveTimezone, timezoneChoices } from "@/lib/whatsapp-umrah/timezone";
import { marketForWhopPlanId } from "@/lib/whatsapp-umrah/whop-plans";
import { requireTravelPage } from "@/lib/zeen/access";
import { cleanRules } from "@/lib/zeen/agent-rules";
import { asHandoffMode } from "@/lib/zeen/assign";
import { teamMembers } from "@/lib/zeen/crm";
import { agencyCurrency } from "@/lib/zeen/kb/store";
import { daysFrom, type SettingsState } from "@/lib/zeen/settings";
import { ConnectPanel } from "../../../whatsapp-umrah/[agencyId]/ConnectPanel";
import { SettingsView } from "./SettingsView";

export const metadata = { title: "Settings" };

export default async function SettingsPage({ params }: { params: Promise<{ agencyId: string }> }) {
  const { agencyId } = await params;
  const { agency, userId } = await requireTravelPage(agencyId);
  const [settings, memberships, myAlerts, members, occasions, usage, currency] = await Promise.all([
    db.waAgentSettings.findUnique({ where: { agencyId } }),
    db.waMembership.findMany({ where: { agencyId }, orderBy: { createdAt: "asc" }, select: { userId: true, role: true, alertOptInAt: true, user: { select: { email: true } } } }),
    // Phone numbers are only ever loaded for the person looking: a teammate's number is theirs, so it never reaches this page.
    db.waMembership.findFirst({ where: { agencyId, userId }, select: { alertPhone: true } }),
    teamMembers(agencyId),
    db.waOccasion.findMany({ where: { agencyId }, orderBy: { startDate: "asc" } }),
    withinCap(agencyId),
    agencyCurrency(agencyId),
  ]);

  const team = memberships.map((m) => {
    const look = members.find((x) => x.userId === m.userId);
    const mine = m.userId === userId;
    return {
      userId: m.userId,
      name: look?.name ?? m.user.email ?? "Teammate",
      email: m.user.email ?? "",
      initial: look?.initial ?? "?",
      color: look?.color ?? "#9BDDFF",
      owner: m.role === "OWNER",
      alertPhone: mine ? (myAlerts?.alertPhone ?? null) : null,
      // A consent date is only ever saved together with a number (see saveMyAlertsAction).
      alertsOn: !!m.alertOptInAt,
    };
  });
  const meOwner = team.some((m) => m.userId === userId && m.owner);

  const market = marketForWhopPlanId(agency.subscription?.whopPlanId)?.market;
  const timezone = resolveTimezone(settings?.timezone, market);
  const initial: SettingsState = {
    tone: settings?.tone === "FORMAL" ? "FORMAL" : "WARM",
    signOff: !!settings?.signOff?.trim(),
    languages: (settings?.languagesEnabled ?? ["en", "ar", "tr", "ur"]).filter((l): l is Language => (LANGUAGES as readonly string[]).includes(l)),
    open247: settings?.awayMode !== "AWAY_MESSAGE_ONLY",
    days: daysFrom((settings?.businessHours ?? null) as BusinessHours | null),
    timezone,
    awayMessage: settings?.awayMessage ?? "",
    rules: cleanRules(settings?.handoffRules),
    recipients: (settings?.handoffRecipientIds ?? []).filter((id) => team.some((m) => m.userId === id)),
    roundRobin: asHandoffMode(settings?.handoffMode) === "round_robin",
    retentionMonths: settings?.retentionMonths ?? 12,
    replyLimit: settings?.monthlyReplyLimit ? String(settings.monthlyReplyLimit) : "",
  };

  const wa = agency.whatsapp;
  const connected = wa?.status === "CONNECTED";
  const email = memberships.find((m) => m.userId === userId)?.user.email ?? "";
  const whatsapp = connected ? (
    <div className="flex items-center gap-[14px] rounded-2xl border border-[rgba(255,255,255,0.08)] bg-[rgba(255,255,255,0.02)] p-[14px]">
      <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-xl border border-[rgba(61,220,151,0.45)] bg-[rgba(61,220,151,0.12)] text-mint"><ZIcon name="phoneBubble" size={19} /></span>
      <div className="min-w-0 flex-1">
        <div className="text-[15px]">{wa.displayPhoneNumber ?? "Your number"}</div>
        <div className="text-[12.5px] text-dim">{wa.lastError ? wa.lastError : "Connected"}</div>
      </div>
      <Pill color={wa.lastError ? "#FFD27A" : "#3DDC97"} dot>{wa.lastError ? "Check this" : "Connected"}</Pill>
      {meOwner && (
        <Modal title="Manage your WhatsApp number" description="Reconnect your number, or connect a different one." trigger={<button type="button" className="inline-flex h-9 cursor-pointer items-center rounded-full border border-[rgba(255,255,255,0.12)] bg-[rgba(255,255,255,0.035)] px-4 text-[14px] text-soft">Manage</button>}>
          <ConnectPanel agency={agency} email={email} />
        </Modal>
      )}
    </div>
  ) : meOwner ? (
    <ConnectPanel agency={agency} email={email} />
  ) : (
    <div className="text-[13.5px] text-mist">No number is connected yet. The owner can connect it here.</div>
  );

  const sub = agency.subscription;
  return (
    <SettingsView
      agencyId={agencyId}
      agencyName={agency.name}
      meId={userId}
      isOwner={meOwner}
      initial={initial}
      currency={currency}
      timezones={timezoneChoices(timezone)}
      team={team}
      occasions={occasions.map((o) => ({ id: o.id, name: o.name, label: formatOccasionDates(o.startDate, o.endDate) }))}
      whatsapp={whatsapp}
      seats={zeenPlan(sub?.plan).seats}
      usage={{ used: usage.used, cap: usage.cap, planCap: usage.planCap }}
      billing={sub ? { planName: `Zeen ${zeenPlan(sub.plan).name}`, active: sub.status === "ACTIVE", statusLabel: sub.status === "ACTIVE" ? "Active" : sub.status === "PAST_DUE" ? "Payment due" : "Cancelled", replies: zeenPlan(sub.plan).replies, catalogue: zeenPlan(sub.plan).catalogue, canCancel: !!sub.whopMembershipId && sub.status === "ACTIVE" } : null}
    />
  );
}
