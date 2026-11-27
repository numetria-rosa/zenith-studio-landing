/* Who gets a chat that Zeen hands to the team. "Everyone": every chosen recipient is told and anyone can take it.
   "Round robin": each hand-off goes to the chosen person who has waited longest since their last one. */

export type Member = { userId: string; lastAssignedAt: Date | null };

/** The people who receive hand-offs: the chosen ones who are still on the team, or the whole team when none are chosen. */
export function recipientsOf<T extends Member>(members: T[], chosen: string[]): T[] {
  const picked = members.filter((m) => chosen.includes(m.userId));
  return picked.length ? picked : members;
}

/** Never-assigned people first, then the one assigned longest ago; the user id settles a tie so the order is stable. */
export function nextInTurn<T extends Member>(members: T[]): T | null {
  return [...members].sort((a, b) => (a.lastAssignedAt?.getTime() ?? 0) - (b.lastAssignedAt?.getTime() ?? 0) || a.userId.localeCompare(b.userId))[0] ?? null;
}

export const HANDOFF_MODES = ["everyone", "round_robin"] as const;
export type HandoffMode = (typeof HANDOFF_MODES)[number];
export const asHandoffMode = (v: unknown): HandoffMode => (v === "round_robin" ? "round_robin" : "everyone");
