import { Children, type ReactNode } from "react";

import { cn } from "@/lib/utils";

/** Shared filter section container: grid columns adapt to the field count. */
export function FilterBar({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  const count = Children.toArray(children).filter(Boolean).length;
  const cols =
    count === 1
      ? "grid-cols-1"
      : count === 2
        ? "grid-cols-1 sm:grid-cols-2"
        : count === 3
          ? "grid-cols-1 sm:grid-cols-2 lg:grid-cols-3"
          : "grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-6";
  return (
    <div
      className={cn(
        "rounded-xl border border-slate-800/80 bg-slate-900/50 p-3.5",
        className,
      )}
    >
      <div className={cn("grid gap-3 items-end", cols)}>{children}</div>
    </div>
  );
}

/** One labelled filter control — keeps every field on the same baseline. */
export function FilterField({
  label,
  children,
  className,
}: {
  label?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex min-w-0 flex-col gap-1.5", className)}>
      {label ? (
        <label className="truncate whitespace-nowrap text-[11px] font-semibold uppercase tracking-wider text-slate-400">
          {label}
        </label>
      ) : null}
      <div className="w-full min-w-0 [&>*]:w-full [&>*]:min-w-0 [&_input]:h-9 [&_button]:h-9">
        {children}
      </div>
    </div>
  );
}
