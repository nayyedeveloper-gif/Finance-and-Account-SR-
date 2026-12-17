import type { ReactNode } from "react";

import { TruncatedText } from "@/components/ui/truncated-text";
import { cn } from "@/lib/utils";

/** Standard page header: title (+ optional subtitle/badge) with a wrapping actions slot. */
export function PageHeader({
  title,
  subtitle,
  eyebrow,
  badge,
  actions,
  className,
}: {
  title: ReactNode;
  subtitle?: ReactNode;
  eyebrow?: ReactNode;
  badge?: ReactNode;
  actions?: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between",
        className,
      )}
    >
      <div className="flex min-w-[240px] flex-1 flex-col gap-2">
        {eyebrow ? (
          <p className="text-sm leading-relaxed text-muted-foreground">{eyebrow}</p>
        ) : null}
        <div className="flex min-w-0 items-center gap-2">
          <h1 className="whitespace-normal break-words text-xl font-semibold leading-relaxed">
            {title}
          </h1>
          {badge}
        </div>
        {subtitle ? (
          <TruncatedText
            multiline
            className="text-sm leading-relaxed text-muted-foreground"
          >
            {subtitle}
          </TruncatedText>
        ) : null}
      </div>
      {actions ? (
        <div className="flex w-full flex-wrap items-center justify-between gap-2 xl:w-auto xl:justify-end [&>*:last-child]:ml-auto">
          {actions}
        </div>
      ) : null}
    </div>
  );
}
