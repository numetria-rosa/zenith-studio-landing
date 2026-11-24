import type { SVGProps } from "react";

/* The icon paths used by the Zeen travel designs (24x24 viewBox, 1.8 stroke, round caps), copied from reference/source. More are added
   with the screens that use them. */
const PATHS = {
  check: "M5 12.5l4.5 4.5L19 7.5",
  x: "M6 6l12 12M18 6L6 18",
  plus: "M12 5v14 M5 12h14",
  minus: "M5 12h14",
  arrow: "M5 12h14M13 6l6 6-6 6",
  chevronDown: "M6 9l6 6 6-6",
} as const;

export type ZIconName = keyof typeof PATHS;

export function ZIcon({ name, size = 16, strokeWidth = 1.8, ...rest }: { name: ZIconName; size?: number; strokeWidth?: number } & Omit<SVGProps<SVGSVGElement>, "name">) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...rest}>
      <path d={PATHS[name]} />
    </svg>
  );
}
