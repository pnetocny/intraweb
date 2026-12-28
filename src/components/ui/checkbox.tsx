"use client";

import type { ComponentProps } from "react";
import { cn } from "cn";

export function Checkbox({
  className,
  ...props
}: ComponentProps<"input">) {
  return (
    <input
      type="checkbox"
      data-slot="checkbox"
      className={cn(
        "size-4 shrink-0 rounded border border-[var(--border)] accent-[var(--brand-primary)] focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-[var(--focus-ring)]/50 disabled:cursor-not-allowed disabled:opacity-50",
        className,
      )}
      {...props}
    />
  );
}
