/* The sidebar numbers the design shows, shared by the development-only preview pages. */
export const SIDEBAR = {
  base: "/zeen-dev",
  agencyName: "Bluewave Travel",
  status: { color: "#3DDC97", text: "{agent} is live" },
  phone: "+44 [number]",
  needsYou: 3,
  unanswered: 7,
  usage: { used: 412, cap: 2000 },
  team: [{ initial: "S" }, { initial: "J" }, { initial: "M" }],
  me: { name: "Sarah Collins", role: "Owner" as const, teamSize: 3 },
};
export const TEAM = [
  { userId: "s", name: "Sarah", initial: "S", color: "#9BDDFF" },
  { userId: "j", name: "James", initial: "J", color: "#C7B0FF" },
  { userId: "m", name: "Mia", initial: "M", color: "#FFD27A" },
];
