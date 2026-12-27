import { cache } from "react";
import { db } from "@/lib/db";
import { withinCap } from "@/lib/whatsapp-umrah/entitlements";
import { currencyForWhopPlanId } from "@/lib/whatsapp-umrah/whop-plans";
import { soldCurrency, zeenPlan } from "@/lib/zeen/plans";
import { zeenWhopPlan } from "@/lib/zeen/whop-ids";
import { dueLabel, replyDueAt } from "@/lib/zeen/business-desk";
import { bySeverity } from "./derive";
import { showTestData } from "./test-data";
import type { AttentionItem } from "./types";

/* Zeen in Zenith HQ: every travel agency with where it stands, and the things about them that need the owner. */

const HOUR = 3_600_000;

export type ZeenState = { key: "paying" | "trial" | "trial_over" | "past_due" | "cancelled" | "unpaid"; label: string };

/** `trialEndsAt` is set while the trial runs and cleared by the first real payment, so a past date means nobody has paid yet. */
export function zeenState(sub: { status: string; trialEndsAt: Date | null; whopMembershipId: string | null } | null, now: Date): ZeenState {
  if (!sub) return { key: "unpaid", label: "No plan" };
  if (sub.status === "CANCELLED") return { key: "cancelled", label: "Cancelled" };
  if (sub.status === "PAST_DUE") return { key: "past_due", label: "Payment failed" };
  if (sub.trialEndsAt) {
    const h = (sub.trialEndsAt.getTime() - now.getTime()) / HOUR;
    if (h <= 0) return { key: "trial_over", label: "Trial over, not paid yet" };
    return { key: "trial", label: h < 48 ? `Trial, ${Math.max(1, Math.round(h))} h left` : `Trial, ${Math.round(h / 24)} days left` };
  }
  return sub.whopMembershipId ? { key: "paying", label: "Paying" } : { key: "unpaid", label: "Access without a payment" };
}

/** What stands between this agency and Zeen answering its customers; null when it is live. */
export function zeenNextStep(a: { trips: number; whatsapp: string | null; status: string; agentPausedAt: Date | null; askedForHelp: boolean }): string | null {
  if (a.askedForHelp && a.whatsapp !== "CONNECTED") return "Asked you to connect their number";
  if (a.whatsapp === "ERROR") return "WhatsApp connection has an error";
  if (a.trips === 0) return "Add their trips";
  if (a.whatsapp !== "CONNECTED") return "Connect their WhatsApp number";
  if (a.agentPausedAt) return "Switched off by the agency";
  return a.status === "LIVE" ? null : "Paused";
}

// ponytail: withinCap runs a few queries per agency; replace it with grouped queries past about 50 agencies.
export const getZeenAgencies = cache(async function getZeenAgencies() {
  const now = new Date();
  const rows = await db.waAgency.findMany({
    where: { vertical: "travel", ...((await showTestData()) ? {} : { isTest: false }) },
    orderBy: { createdAt: "desc" },
    select: {
      id: true, name: true, country: true, status: true, isTest: true, agentPausedAt: true, createdAt: true,
      subscription: { select: { plan: true, status: true, trialEndsAt: true, whopMembershipId: true, whopPlanId: true } },
      whatsapp: { select: { status: true, displayPhoneNumber: true } },
      memberships: { where: { role: "OWNER" }, take: 1, select: { user: { select: { name: true, email: true } } } },
      manualConnectRequests: { where: { status: "PENDING" }, take: 1, select: { id: true } },
      conversations: { where: { lastCustomerMessageAt: { not: null } }, orderBy: { lastCustomerMessageAt: "desc" }, take: 1, select: { lastCustomerMessageAt: true } },
      _count: { select: { kbDocuments: { where: { status: "LIVE", kind: { in: ["TRIP", "GROUP_PACKAGE"] } } } } },
    },
  });
  return Promise.all(
    rows.map(async (a) => {
      const usage = await withinCap(a.id);
      const plan = zeenPlan(a.subscription?.plan);
      const whop = zeenWhopPlan(a.subscription?.whopPlanId);
      const state = zeenState(a.subscription, now);
      return {
        id: a.id,
        name: a.name,
        country: a.country,
        isTest: a.isTest,
        createdAt: a.createdAt,
        owner: a.memberships[0]?.user ?? null,
        state,
        planName: `${plan.name}${whop?.yearly ? ", yearly" : ""}`,
        catalogue: plan.catalogue,
        trialEndsAt: a.subscription?.trialEndsAt ?? null,
        /** What it is worth a month in pounds, once it pays. */
        monthlyGbp: (plan.gbp[soldCurrency(currencyForWhopPlanId(a.subscription?.whopPlanId))] * (whop?.yearly ? 10 : 12)) / 12,
        trips: a._count.kbDocuments,
        phone: a.whatsapp?.displayPhoneNumber ?? null,
        nextStep: zeenNextStep({ trips: a._count.kbDocuments, whatsapp: a.whatsapp?.status ?? null, status: a.status, agentPausedAt: a.agentPausedAt, askedForHelp: a.manualConnectRequests.length > 0 }),
        lastMessageAt: a.conversations[0]?.lastCustomerMessageAt ?? null,
        usage,
      };
    })
  );
});
export type ZeenAgencyRow = Awaited<ReturnType<typeof getZeenAgencies>>[number];

export const listBusinessRequests = cache(() => db.zeenBusinessRequest.findMany({ orderBy: { createdAt: "desc" }, take: 200 }));

type QueueAgency = Pick<ZeenAgencyRow, "name" | "state" | "nextStep" | "createdAt" | "trialEndsAt"> & { usage: { limit: "replies" | "budget" | null } };

export function zeenAttention(agencies: QueueAgency[], requests: { id: string; agencyName: string; name: string; status: string; createdAt: Date }[], now: Date): AttentionItem[] {
  const items: AttentionItem[] = [];
  for (const r of requests) {
    if (r.status !== "NEW") continue;
    const due = dueLabel(replyDueAt(r.createdAt), now);
    items.push({ kind: "zeen", severity: due.late ? "red" : "amber", icon: "mail", title: `Zeen Business request · ${r.agencyName}`, subtitle: `${r.name} is waiting. ${due.text}`, actionLabel: "Reply", href: "/admin/zeen-business" });
  }
  for (const a of agencies) {
    const add = (severity: AttentionItem["severity"], icon: AttentionItem["icon"], title: string, subtitle: string) => items.push({ kind: "zeen", severity, icon, title: `${title} · ${a.name}`, subtitle, actionLabel: "Open Zeen", href: "/admin/zeen" });
    if (a.state.key === "past_due") add("red", "card", "Zeen payment failed", "Zeen has stopped answering their customers");
    if (a.state.key === "trial_over") add("amber", "card", "Zeen trial over", "No payment has arrived. Check it in Whop");
    if (a.state.key !== "trial" && a.state.key !== "paying") continue;
    if (a.usage.limit) add("amber", "alert", a.usage.limit === "replies" ? "All Zeen replies used" : "Zeen AI allowance used", a.state.key === "trial" ? "Their trial replies are gone, a good moment to write to them" : "Zeen is paused until next month or a bigger plan");
    const waiting = now.getTime() - a.createdAt.getTime() > 24 * HOUR;
    const endsSoon = a.trialEndsAt && a.trialEndsAt.getTime() - now.getTime() < 24 * HOUR;
    if (a.nextStep && (waiting || endsSoon || a.nextStep.startsWith("Asked"))) add("amber", "clock", "Zeen setup is stuck", a.nextStep);
  }
  return bySeverity(items);
}
