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

function childNodes(node: ReactNode): ReactNode {
  return isValidElement(node)
    ? (node.props as { children?: ReactNode }).children
    : undefined;
}

function nodeHasDateInput(node: ReactNode): boolean {
  let found = false;
  Children.forEach(node, (child) => {
    if (found || child == null || typeof child === "boolean") return;
    if (!isValidElement(child)) return;
    const props = child.props as { type?: string; children?: ReactNode };
    if (props.type === "date") {
      found = true;
      return;
    }
    if (nodeHasDateInput(props.children)) found = true;
  });
  return found;
}

/** True when a wrapper exists only to group labelled filter fields. */
function containsFilterField(node: ReactNode): boolean {
  let found = false;
  Children.forEach(node, (child) => {
    if (found || child == null || typeof child === "boolean") return;
    if (!isValidElement(child)) return;
    if (child.type === FilterField) {
      found = true;
      return;
    }
    if (child.type === Fragment || typeof child.type === "string") {
      if (containsFilterField(childNodes(child))) found = true;
    }
  });
  return found;
}

/**
 * Flatten <>...</> so cloneElement never puts className on a Fragment.
 * Also lift nested From/To groups into the parent grid, so each date field
 * gets its own column instead of sharing one squeezed cell.
 */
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
    if (
      isValidElement(child) &&
      typeof child.type === "string" &&
      containsFilterField(childNodes(child))
    ) {
      out.push(...flattenFilterChildren(childNodes(child)));
      return;
    }
    out.push(child);
  });
  return out;
}

function isDateField(child: ReactElement): boolean {
  return (
    child.type === FilterField &&
    nodeHasDateInput((child.props as { children?: ReactNode }).children)
  );
}

/** Keep From and To on the same mid-screen row instead of splitting the pair. */
function smSpansForUnits(dateFlags: boolean[]): number[] {
  const spans = dateFlags.map((_, index) => smSpanFor(dateFlags.length, index));
  const firstDate = dateFlags.findIndex(Boolean);
  const dateCount = dateFlags.filter(Boolean).length;
  if (dateCount < 2 || firstDate < 0 || !dateFlags[firstDate + 1]) return spans;

  let col = 0;
  const starts: number[] = [];
  for (let index = 0; index < spans.length; index += 1) {
    const span = spans[index] >= 2 ? 2 : 1;
    if (col > 0 && col + span > 2) col = 0;
    starts[index] = col;
    col = (col + span) % 2;
  }

  const secondDate = firstDate + 1;
  const paired = starts[firstDate] === 0 && starts[secondDate] === 1;
  if (!paired && firstDate > 0) spans[firstDate - 1] = 2;
  spans[firstDate] = 1;
  spans[secondDate] = 1;
  return spans;
}

function lastRowUsed(spans: number[]): number {
  let used = 0;
  for (const span of spans) {
    if (used > 0 && used + span > 12) used = 0;
    used += span;
    if (used > 12) used -= 12;
  }
  return used;
}

/**
 * Date fields need about three columns for the full date. When the other
 * filters already fill the row, From and To move to the next row at half width.
 */
function lgSpansForUnits(dateFlags: boolean[]): number[] {
  const unitCount = dateFlags.length;
  const dateCount = dateFlags.filter(Boolean).length;
  if (dateCount === 0) {
    return dateFlags.map((_, index) => lgSpanFor(unitCount, index));
  }

  const nonDateCount = unitCount - dateCount;
  const nonDateSpans: number[] = [];
  if (nonDateCount === 1 && dateCount === 2) {
    nonDateSpans.push(6);
  } else if (nonDateCount === 2 && dateCount === 2) {
    nonDateSpans.push(3, 3);
  } else {
    for (let index = 0; index < nonDateCount; index += 1) {
      nonDateSpans.push(lgSpanFor(nonDateCount, index));
    }
  }

  const used = lastRowUsed(nonDateSpans);
  const datesFit = nonDateCount === 0 || used + dateCount * 3 <= 12;
  const dateSpan = datesFit ? 3 : dateCount === 1 ? 6 : Math.max(3, Math.floor(12 / dateCount));

  let nonDateIndex = 0;
  return dateFlags.map((isDate) => {
    if (isDate) return dateSpan;
    const span = nonDateSpans[nonDateIndex] ?? 2;
    nonDateIndex += 1;
    return span;
  });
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
  const units = kids.filter(isUnit);
  const dateFlags = units.map(isDateField);
  const smSpans = smSpansForUnits(dateFlags);
  const lgSpans = lgSpansForUnits(dateFlags);

  const mapped = kids.map((child, index) => {
    if (!isValidElement(child) || child.type === Fragment) return child;
    const cls = classOf(child).replace(COL_SPAN_RE, "");
    const key = child.key ?? `fb-${index}`;
    if (isUnit(child)) {
      const unitIndex = kids.slice(0, index + 1).filter(isUnit).length - 1;
      const lgSpan = lgSpans[unitIndex] ?? 2;
      return cloneElement(child as ReactElement<{ className?: string }>, {
        key,
        className: cn(
          cls,
          SM_SPANS[smSpans[unitIndex] ?? 1],
          LG_SPANS[lgSpan] ?? "lg:col-span-3",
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
  const dateField = nodeHasDateInput(children);
  return (
    <div
      className={cn(
        "flex flex-col gap-1.5",
        dateField ? "min-w-[11.5rem]" : "min-w-0",
        className,
      )}
    >
      {label ? (
        <label className="block whitespace-nowrap text-[11px] font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-400">
          <TruncatedText>{label}</TruncatedText>
        </label>
      ) : null}
      <div
        className={cn(
          "w-full [&_input]:h-9 [&_button]:h-9",
          dateField
            ? "[&>*]:w-full [&_input[type=date]]:min-w-[11.5rem]"
            : "min-w-0 [&>*]:w-full [&>*]:min-w-0",
        )}
      >
        {children}
      </div>
    </div>
  );
}
