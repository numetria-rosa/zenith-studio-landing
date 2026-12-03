/* Business hours and away mode - spec 3.5. WaAgentSettings.businessHours
   is untyped Json in the schema (no dashboard UI has written one yet),
   so the shape lives here as the one place that reads/writes it.
   Unset/null businessHours means "always open" - a reasonable default
   for an agent that's designed to answer 24/7 anyway, and means an
   agency that never touches this setting behaves exactly like before
   this feature existed. */

export type DayHours = { open: string; close: string } | null; // "09:00"/"17:00" 24h, or null = closed that day
export type BusinessHours = Partial<Record<"mon" | "tue" | "wed" | "thu" | "fri" | "sat" | "sun", DayHours>>;

const DAY_KEYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"] as const;

function parseHoursJson(value: unknown): BusinessHours | null {
  if (!value || typeof value !== "object") return null;
  return value as BusinessHours;
}

/** True if `now` (in the agency's own timezone) falls inside a
    configured open window. Always true if businessHours is unset. IANA
    timezone via Intl - no library needed, this repo already leans on
    platform APIs elsewhere for exactly this reason. */
/** The weekday and minutes since midnight at `when`, in the agency's own timezone. */
function localParts(timezone: string, when: Date) {
  const parts = new Intl.DateTimeFormat("en-GB", { timeZone: timezone, weekday: "short", hour: "2-digit", minute: "2-digit", hour12: false }).formatToParts(when);
  const weekday = parts.find((p) => p.type === "weekday")?.value.toLowerCase().slice(0, 3);
  const hour = Number(parts.find((p) => p.type === "hour")?.value);
  const minute = Number(parts.find((p) => p.type === "minute")?.value);
  return { dayKey: DAY_KEYS.find((d) => d === weekday), minutes: hour * 60 + minute };
}

const minutesOf = (clock: string) => { const [h, m] = clock.split(":").map(Number); return h * 60 + m; };

export function isWithinBusinessHours(businessHoursJson: unknown, timezone: string, now = new Date()): boolean {
  const hours = parseHoursJson(businessHoursJson);
  if (!hours) return true;

  const { dayKey, minutes } = localParts(timezone, now);
  if (!dayKey) return true; // couldn't resolve the day - fail open rather than wrongly going silent

  const today = hours[dayKey];
  if (!today) return false; // explicitly marked closed
  return minutes >= minutesOf(today.open) && minutes < minutesOf(today.close);
}

/** When the team next opens (looking a week ahead): the day, to name in the customer's language, and the opening time.
    Null when they are open now, when no hours are set, or when no day in the week is open. */
export function nextOpening(businessHoursJson: unknown, timezone: string, now = new Date()): { at: Date; time: string } | null {
  const hours = parseHoursJson(businessHoursJson);
  if (!hours || isWithinBusinessHours(businessHoursJson, timezone, now)) return null;
  for (let ahead = 0; ahead <= 7; ahead++) {
    const at = new Date(now.getTime() + ahead * 86_400_000);
    const { dayKey, minutes } = localParts(timezone, at);
    const day = dayKey ? hours[dayKey] : null;
    if (!day || (ahead === 0 && minutes >= minutesOf(day.open))) continue; // closed that day, or today's opening has already passed
    return { at, time: day.open };
  }
  return null;
}
