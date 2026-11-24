"use client";

import * as PopoverPrimitive from "@radix-ui/react-popover";
import type { ComponentPropsWithoutRef } from "react";
import { FOCUS } from "./buttons";
import { cx } from "./logic";

export const Popover = PopoverPrimitive.Root;
export const PopoverTrigger = PopoverPrimitive.Trigger;
export const PopoverAnchor = PopoverPrimitive.Anchor;

/** A menu or dropdown surface: #0E0F16 with a hairline border, 14px radius and a deep shadow. */
export function PopoverContent({ className, sideOffset = 8, align = "start", ...props }: ComponentPropsWithoutRef<typeof PopoverPrimitive.Content>) {
  return (
    <PopoverPrimitive.Portal>
      <PopoverPrimitive.Content
        sideOffset={sideOffset}
        align={align}
        className={cx("z-50 rounded-[14px] border border-[rgba(255,255,255,0.10)] bg-popover p-1.5 text-frost shadow-[0_18px_48px_rgba(0,0,0,0.55)] outline-none", className)}
        {...props}
      />
    </PopoverPrimitive.Portal>
  );
}

/** One row in a popover menu. */
export function PopoverItem({ className, active = false, ...props }: ComponentPropsWithoutRef<"button"> & { active?: boolean }) {
  return (
    <button
      type="button"
      data-active={active}
      className={cx("flex h-10 w-full cursor-pointer items-center justify-between gap-3 rounded-[10px] px-3 text-left text-[14px] text-soft hover:bg-[rgba(255,255,255,0.05)] data-[active=true]:bg-[rgba(255,255,255,0.05)] disabled:cursor-not-allowed disabled:opacity-50", FOCUS, className)}
      {...props}
    />
  );
}
