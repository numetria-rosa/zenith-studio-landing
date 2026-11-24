import Link from "next/link";
import type { AnchorHTMLAttributes, ButtonHTMLAttributes } from "react";
import { cx } from "./logic";

/** The cyan focus ring from the design (`outline: 2px solid #5CC8FF; outline-offset: 2px`), shown for keyboard focus only. */
export const FOCUS = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan";

type AsButton = ButtonHTMLAttributes<HTMLButtonElement> & { href?: undefined };
type AsLink = AnchorHTMLAttributes<HTMLAnchorElement> & { href: string };
export type ActionProps = AsButton | AsLink;

/** A real <button>, or a real link when `href` is given. */
function Action({ className, ...props }: ActionProps) {
  if (typeof props.href === "string") {
    const { href, ...rest } = props as AsLink;
    return <Link href={href} className={className} {...rest} />;
  }
  const { type = "button", ...rest } = props as AsButton;
  return <button type={type} className={className} {...rest} />;
}

/** `.bp`: the one mint button per screen. */
export function PrimaryButton({ className, ...props }: ActionProps) {
  return (
    <Action
      className={cx("inline-flex h-[42px] cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-full bg-mint px-[18px] text-[14.5px] font-semibold text-void no-underline shadow-[0_0_24px_rgba(61,220,151,0.22)] disabled:cursor-not-allowed disabled:opacity-50 disabled:shadow-none", FOCUS, className)}
      {...props}
    />
  );
}

/** `.bg`: the glass secondary button. */
export function GlassButton({ className, ...props }: ActionProps) {
  return (
    <Action
      className={cx("inline-flex h-10 cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-full border border-[rgba(255,255,255,0.12)] bg-[rgba(255,255,255,0.035)] px-4 text-[14px] text-soft no-underline disabled:cursor-not-allowed disabled:opacity-50", FOCUS, className)}
      {...props}
    />
  );
}

/** `.bt`: the quiet text button (no fill until hover). */
export function GhostButton({ className, ...props }: ActionProps) {
  return (
    <Action
      className={cx("inline-flex h-[34px] cursor-pointer items-center gap-[7px] whitespace-nowrap rounded-[10px] bg-transparent px-[10px] text-[13.5px] text-mist no-underline hover:bg-[rgba(255,255,255,0.05)] hover:text-frost disabled:cursor-not-allowed disabled:opacity-50", FOCUS, className)}
      {...props}
    />
  );
}

/** `.bi`: the icon button. It needs a label for screen readers. `size="md"` is the 36px rounded square (the Add trip rows render at 36px); `size="lg"` is the 46px round one the Inbox composer uses. */
export function IconButton({ className, size = "md", "aria-label": ariaLabel, ...props }: AsButton & { "aria-label": string; size?: "md" | "lg" }) {
  return (
    <Action
      aria-label={ariaLabel}
      className={cx("inline-flex cursor-pointer items-center justify-center border border-[rgba(255,255,255,0.10)] bg-[rgba(255,255,255,0.03)] text-mist hover:text-frost disabled:cursor-not-allowed disabled:opacity-50", size === "lg" ? "size-[46px] rounded-[23px]" : "size-9 rounded-[11px]", FOCUS, className)}
      {...props}
    />
  );
}
