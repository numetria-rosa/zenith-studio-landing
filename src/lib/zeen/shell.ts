/* Small pure helpers for the Zeen travel shell: the live-status card, the greeting, initials and the team row. */

export type ShellStatus = { color: string; text: string };

const MINT = "#3DDC97";
const AMBER = "#FFD27A";
const EMBER = "#FF9BB0";

/** The card under the agency name: mint when live, ember when WhatsApp is not connected, amber when paused or not live yet. */
export function shellStatus(a: { status: string; agentPausedAt: Date | null; connected: boolean }): ShellStatus {
  if (!a.connected) return { color: EMBER, text: "WhatsApp not connected" };
  if (a.agentPausedAt || a.status === "PAUSED") return { color: AMBER, text: "Zeen is paused" };
  if (a.status === "LIVE") return { color: MINT, text: "Zeen is live" };
  return { color: AMBER, text: "Not live yet" };
}

export function greeting(hour: number): string {
  return hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";
}

export const firstName = (name: string | null | undefined, email?: string | null) => (name?.trim().split(/\s+/)[0] || email?.split("@")[0] || "there");

export const initialOf = (name: string | null | undefined, email?: string | null) => (name?.trim() || email?.trim() || "?").charAt(0).toUpperCase();

/** The colours the design gives the stacked team avatars, in order. */
export const AVATAR_COLORS = ["#9BDDFF", "#C7B0FF", "#FFD27A"] as const;

/** "Owner · 3 on team" (or "Team member · 3 on team"; "Owner" alone when it is just them). */
export function teamLine(role: "OWNER" | "AGENT" | string | undefined, count: number): string {
  const who = role === "AGENT" ? "Team member" : "Owner";
  return count > 1 ? `${who} · ${count} on team` : who;
}
