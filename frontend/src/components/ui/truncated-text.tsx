"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";

import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

type Side = React.ComponentProps<typeof TooltipContent>["side"];

/**
 * Renders clipped text (single-line `truncate`, or `line-clamp-2` when
 * `multiline`) and shows the full text in a tooltip on hover — but only
 * when the text is actually clipped.
 */
export function TruncatedText({
  children,
  className,
  multiline = false,
  side = "top",
}: {
  children: ReactNode;
  className?: string;
  multiline?: boolean;
  side?: Side;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const [clipped, setClipped] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const check = () =>
      setClipped(
        el.scrollWidth > el.clientWidth + 1 ||
          el.scrollHeight > el.clientHeight + 1,
      );
    check();
    document.fonts?.ready.then(check).catch(() => {});
    document.fonts?.addEventListener("loadingdone", check);
    const observer = new ResizeObserver(check);
    observer.observe(el);
    return () => {
      document.fonts?.removeEventListener("loadingdone", check);
      observer.disconnect();
    };
  }, [children]);

  const span = (
    <span
      ref={ref}
      className={cn("block", multiline ? "line-clamp-2" : "truncate", className)}
    >
      {children}
    </span>
  );

  if (!clipped) return span;

  return (
    <TooltipProvider delay={150}>
      <Tooltip>
        <TooltipTrigger render={span} />
        <TooltipContent
          side={side}
          className="max-w-sm whitespace-normal break-words leading-relaxed shadow-xl"
        >
          {children}
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}
