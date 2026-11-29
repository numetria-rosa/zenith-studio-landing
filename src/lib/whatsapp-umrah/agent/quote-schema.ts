/** The JSON schema of the travel agent's extra field (types.ts TripQuoteRequest), shared by both drafters. */
const text = { type: ["string", "null"] } as const;
const whole = { type: ["integer", "null"] } as const;
export const TRIP_QUOTE_SCHEMA = {
  type: ["object", "null"],
  properties: { trip: text, adults: whole, childAges: { type: "array", items: { type: "integer" } }, childrenWithoutAge: whole, travelDate: text, room: text, extras: { type: "array", items: { type: "string" } } },
  required: ["trip", "adults", "childAges", "childrenWithoutAge", "travelDate", "room", "extras"],
  additionalProperties: false,
} as const;
