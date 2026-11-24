/* How a trip looks on a card: the cover gradient follows the first trip type (colours from the design). */

const GRADIENTS: Record<string, [string, string]> = {
  Beach: ["#0E3B4A", "#0B6B5A"],
  "City break": ["#4A2E0E", "#7A4B12"],
  Honeymoon: ["#0B3A5A", "#0E6C8A"],
  Ski: ["#1B2A4A", "#3C5A8A"],
  Family: ["#3A1B4A", "#6A2E7A"],
  Cruise: ["#0E2A4A", "#1E5A8A"],
  Tour: ["#2E3A1B", "#5A6E2A"],
  Adventure: ["#4A1F1B", "#8A3F2E"],
  "Umrah & Hajj": ["#0E3A2E", "#1E6A4A"],
  Luxury: ["#2A2A3A", "#5A4E8A"],
};
const FALLBACK: [string, string] = ["#1B2433", "#2E3F5C"];

export const tripGradient = (types: string[]): string => {
  const [a, b] = GRADIENTS[types[0] ?? ""] ?? FALLBACK;
  return `linear-gradient(135deg, ${a}, ${b})`;
};

/** The dotted overlay every cover has. */
export const COVER_DOTS = "radial-gradient(rgba(255,255,255,0.10) 1px, transparent 1.4px)";
