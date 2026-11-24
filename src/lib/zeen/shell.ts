/* Small pure helpers for the Zeen travel shell: the live-status card, the greeting, initials and the team row. */

export type ShellStatus = { color: string; text: string };

const MINT = "#3DDC97";
const AMBER = "#FFD27A";
const EMBER = "#FF9BB0";

/** The card under the agency name: mint when live, ember when WhatsApp is not connected, amber when paused or not live yet. */
export function shellStatus(a: { status: string; agentPausedAt: Date | null; connected: boolean }): ShellStatus {
  if (!a.connected) return { color: EMBER, text: "WhatsApp not connected" };
  if (a.agentPausedAt || a.status === "PAUSED") return { color: AMBER, text: "{agent} is paused" };
  if (a.status === "LIVE") return { color: MINT, text: "{agent} is live" };
  return { color: AMBER, text: "Not live yet" };
}

export function greeting(hour: number): string {
  return hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";
}

export const firstName = (name: string | null | undefined, email?: string | null) => (name?.trim().split(/\s+/)[0] || email?.split("@")[0] || "there");

export const initialOf = (name: string | null | undefined, email?: string | null) => (name?.trim() || email?.trim() || "?").charAt(0).toUpperCase();

/** The colours the design gives the stacked team avatars, in order. */
export const AVATAR_COLORS = ["#9BDDFF", "#C7B0FF", "#FFD27A"] as const;

/** The role label key for the team row ("Owner" or "Team member"); the Sidebar adds "· N on team" when there is more than one person. */
export const teamRole = (role: "OWNER" | "AGENT" | string | undefined): "Owner" | "Team member" => (role === "AGENT" ? "Team member" : "Owner");
