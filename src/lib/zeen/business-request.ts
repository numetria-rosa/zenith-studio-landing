/* The Zeen Business request form on Zeen's public page. Fixed options except the raw facts (names, email, website). */

export const BUSINESS_OPTIONS = {
  teamSize: ["1 to 3", "4 to 10", "11 to 30", "More than 30"],
  trips: ["Up to 15", "16 to 50", "51 to 100", "More than 100"],
  whatsapp: ["Yes, WhatsApp Business", "Yes, a personal number", "Not yet"],
  billing: ["Monthly by card", "Yearly by card", "Invoice and bank transfer"],
} as const;

export type BusinessRequest = {
  agencyName: string;
  name: string;
  email: string;
  website: string;
  teamSize: string;
  trips: string;
  whatsapp: string;
  billing: string;
  contact: string | null;
};

/** The request, or null when a field is missing or not one of the options. */
export function parseBusinessRequest(body: unknown): BusinessRequest | null {
  const b = (body ?? {}) as Record<string, unknown>;
  // One line each, so nothing typed can add lines to the alert email.
  const text = (k: string, max: number) => (typeof b[k] === "string" ? b[k].replace(/\s+/g, " ").trim().slice(0, max) : "");
  const r = {
    agencyName: text("agencyName", 120),
    name: text("name", 80),
    email: text("email", 120).toLowerCase(),
    website: text("website", 200),
    teamSize: text("teamSize", 20),
    trips: text("trips", 30),
    whatsapp: text("whatsapp", 30),
    billing: text("billing", 30),
    contact: /^[0-9a-z]{8}$/.test(text("contact", 8)) ? text("contact", 8) : null,
  };
  if (!r.agencyName || !r.name || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(r.email)) return null;
  for (const k of Object.keys(BUSINESS_OPTIONS) as (keyof typeof BUSINESS_OPTIONS)[]) {
    if (!(BUSINESS_OPTIONS[k] as readonly string[]).includes(r[k])) return null;
  }
  return r;
}

export const businessAlertText = (r: BusinessRequest) =>
  [
    `Agency: ${r.agencyName}`,
    `Name: ${r.name}`,
    `Email: ${r.email}`,
    `Website: ${r.website || "not given"}`,
    `Team size: ${r.teamSize}`,
    `Live trips and packages: ${r.trips}`,
    `Uses WhatsApp for customers: ${r.whatsapp}`,
    `Prefers to pay: ${r.billing}`,
    "",
    "Answer it from the admin panel, under Zeen Business: the reply is already drafted there. Promised within 1 business day.",
  ].join("\n");
