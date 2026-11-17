"use client";

import * as React from "react";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * Native &lt;select&gt; with the chevron pinned to the right
 * (avoids cramped OS arrows stuck against the label text).
 */
export const NativeSelect = React.forwardRef<
  HTMLSelectElement,
  React.SelectHTMLAttributes<HTMLSelectElement> & { wrapClassName?: string }
>(({ className, wrapClassName, children, ...props }, ref) => (
  <div className={cn("relative", wrapClassName)}>
    <select
      ref={ref}
      className={cn(
        "flex h-8 w-full min-w-[140px] appearance-none rounded-md border border-input bg-transparent py-1 pl-2.5 pr-8 text-sm shadow-xs outline-none",
        "focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50",
        "disabled:cursor-not-allowed disabled:opacity-50",
        className,
      )}
      {...props}
    >
      {children}
    </select>
    <ChevronDown
      aria-hidden
      className="pointer-events-none absolute top-1/2 right-2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground"
    />
  </div>
));
NativeSelect.displayName = "NativeSelect";
