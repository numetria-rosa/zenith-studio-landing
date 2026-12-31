export const KB_TABS = ["trips", "packages", "custom", "faqs", "info", "unanswered", "import"] as const;
export type KbTab = (typeof KB_TABS)[number];

/** The tab named in the address (?tab=), or Trips when it is missing or unknown. */
export const asKbTab = (raw: string | undefined): KbTab => ((KB_TABS as readonly string[]).includes(raw ?? "") ? (raw as KbTab) : "trips");
