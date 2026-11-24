import type { ComponentPropsWithoutRef, CSSProperties, ElementType, ReactNode } from "react";
import { cx, tint } from "./logic";

export { Glass } from "@/components/obsidian/Glass"; // the design's .glass is exactly the existing glass surface

/** `.card`: #0B0C12, hairline border, 22px radius, inset top highlight. */
export function Card<T extends ElementType = "div">({ as, className = "", ...rest }: { as?: T; className?: string } & Omit<ComponentPropsWithoutRef<T>, "as" | "className">) {
  const Tag: ElementType = as ?? "div";
  return <Tag className={cx("rounded-[22px] border border-[rgba(255,255,255,0.09)] bg-card shadow-[inset_0_1px_0_rgba(255,255,255,0.05)]", className)} {...rest} />;
}

/** `.pill`: mono 11px caps, tinted from one colour (fill 10%, border 33%). `variant="onImage"` is the dark pill over a cover image. A span with a fixed height
    plus a border, so it is content-box exactly like the design (26px tall in total). */
export function Pill({ color, variant, dot = false, className = "", style, children, ...rest }: { color?: string; variant?: "onImage"; dot?: boolean; className?: string; style?: CSSProperties; children: ReactNode } & Omit<ComponentPropsWithoutRef<"span">, "className" | "style" | "children" | "color">) {
  const look: CSSProperties = variant === "onImage" ? { background: "rgba(5,6,10,0.45)", border: "1px solid rgba(255,255,255,0.25)", color: "#F5F6F8" } : tint(color ?? "#A9AEBA");
  return (
    <span className={cx("box-content inline-flex h-6 items-center gap-1.5 whitespace-nowrap rounded-full px-[10px] font-mono text-[11px] uppercase tracking-[0.06em]", className)} style={{ ...look, ...style }} {...rest}>
      {dot && <span className="size-[6px] rounded-[3px]" style={{ background: variant === "onImage" ? "#F5F6F8" : (color ?? "#A9AEBA") }} />}
      {children}
    </span>
  );
}

/** `.lab`: the small mono caps label. */
export function MonoLabel<T extends ElementType = "div">({ as, className = "", ...rest }: { as?: T; className?: string } & Omit<ComponentPropsWithoutRef<T>, "as" | "className">) {
  const Tag: ElementType = as ?? "div";
  return <Tag className={cx("font-mono text-[11.5px] uppercase tracking-[0.16em] text-dim", className)} {...rest} />;
}

/** `.fl`: the label above a field. */
export function Label({ className = "", ...rest }: ComponentPropsWithoutRef<"label">) {
  return <label className={cx("mb-2 block text-[13.5px] text-soft", className)} {...rest} />;
}

/** `.hint`: grey help text under a field. */
export function Hint({ className = "", ...rest }: ComponentPropsWithoutRef<"div">) {
  return <div className={cx("mt-2 text-[13px] leading-[1.5] text-dim", className)} {...rest} />;
}

/** `.hr`: the hairline between sections. */
export function Divider({ className = "" }: { className?: string }) {
  return <div className={cx("h-px bg-[rgba(255,255,255,0.07)]", className)} role="separator" />;
}

/** `.tile` as an avatar: a round initial (or glyph) on a colour. Pass the background in `style` (a colour or gradient). */
export function Avatar({ size = 28, className = "", style, children }: { size?: number; className?: string; style?: CSSProperties; children?: ReactNode }) {
  return (
    <span className={cx("inline-flex shrink-0 items-center justify-center font-bold text-void", className)} style={{ width: size, height: size, borderRadius: size / 2, ...style }}>
      {children}
    </span>
  );
}
