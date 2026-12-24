import {
  Children,
  cloneElement,
  Fragment,
  isValidElement,
  type ReactElement,
  type ReactNode,
} from "react";

import { TruncatedText } from "@/components/ui/truncated-text";
import { cn } from "@/lib/utils";

const COL_SPAN_RE = /\s*(?:sm|md|lg|xl):col-span-\d+/g;

// Literal class names so Tailwind emits every span the mapper can assign.
const LG_SPANS: Record<number, string> = {
  12: "lg:col-span-12",
  8: "lg:col-span-8",
  6: "lg:col-span-6",
  4: "lg:col-span-4",
  3: "lg:col-span-3",
  2: "lg:col-span-2",
};

/** SEARCH (unit 0) gets the leftover width; every row totals 12 columns on lg. */
function lgSpanFor(unitCount: number, index: number): number {
  if (unitCount <= 1) return 12;
  if (unitCount === 2) return index === 0 ? 8 : 4;
  if (unitCount === 3) return index === 0 ? 6 : 3;
  if (unitCount === 4) return index === 0 ? 6 : 2;
  if (unitCount === 5) return index === 0 ? 4 : 2;
  return 2;
}

/**
 * Mid screens use a 2-column grid. Stretch the first field (usually Search)
 * across the row, and stretch a leftover last field so it does not sit half-width.
 */
function smSpanFor(unitCount: number, index: number): number {
  if (unitCount <= 1) return 2;
  if (index === 0) return 2;
  const remaining = unitCount - 1;
  const remainingIndex = index - 1;
  if (remaining % 2 === 1 && remainingIndex === remaining - 1) return 2;
  return 1;
}

const SM_SPANS: Record<number, string> = {
  1: "sm:col-span-1",
  2: "sm:col-span-2",
};

/** Flatten <>...</> so cloneElement never puts className on a Fragment. */
function flattenFilterChildren(children: ReactNode): ReactNode[] {
  const out: ReactNode[] = [];
  Children.forEach(children, (child) => {
    if (child == null || typeof child === "boolean") return;
    if (isValidElement(child) && child.type === Fragment) {
      out.push(
        ...flattenFilterChildren(
          (child.props as { children?: ReactNode }).children,
        ),
      );
      return;
    }
    out.push(child);
  });
  return out;
}

/** Shared filter section container: 12-col grid, fields stretch edge-to-edge. */
export function FilterBar({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  const kids = flattenFilterChildren(children);
  const classOf = (c: ReactElement) =>
    (c.props as { className?: string }).className ?? "";
  // Filter fields, plus composite children that carry an explicit partial span.
  const isUnit = (c: ReactNode): c is ReactElement =>
    isValidElement(c) &&
    c.type !== Fragment &&
    (c.type === FilterField ||
      (/lg:col-span-\d+/.test(classOf(c)) &&
        !/lg:col-span-12/.test(classOf(c))));
  const unitCount = kids.filter(isUnit).length;

  let unitIndex = -1;
  const mapped = kids.map((child, index) => {
    if (!isValidElement(child) || child.type === Fragment) return child;
    const cls = classOf(child).replace(COL_SPAN_RE, "");
    const key = child.key ?? `fb-${index}`;
    if (isUnit(child)) {
      unitIndex += 1;
      return cloneElement(child as ReactElement<{ className?: string }>, {
        key,
        className: cn(
          cls,
          SM_SPANS[smSpanFor(unitCount, unitIndex)],
          LG_SPANS[lgSpanFor(unitCount, unitIndex)],
        ),
      });
    }
    // Footer / preset rows and other extras always take a full row.
    return cloneElement(child as ReactElement<{ className?: string }>, {
      key,
      className: cn(cls, "sm:col-span-2 lg:col-span-12"),
    });
  });

  return (
    <div
      className={cn(
        "rounded-xl border border-slate-200 bg-white p-3.5 shadow-xs dark:border-slate-800/80 dark:bg-slate-900/50 dark:shadow-none",
        className,
      )}
    >
      <div className="grid w-full grid-cols-1 items-end gap-3 sm:grid-cols-2 lg:grid-cols-12">
        {mapped}
      </div>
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
        <label className="block whitespace-nowrap text-[11px] font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-400">
          <TruncatedText>{label}</TruncatedText>
        </label>
      ) : null}
      <div className="w-full min-w-0 [&>*]:w-full [&>*]:min-w-0 [&_input]:h-9 [&_button]:h-9">
        {children}
      </div>
    </div>
  );
}
