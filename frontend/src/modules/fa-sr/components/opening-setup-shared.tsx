"use client";

import { type ReactNode } from "react";
import type { FaSrBranch } from "@/modules/fa-sr/types";
import { TableHead } from "@/components/ui/table";
import { cn } from "@/lib/utils";
import { Pencil, Trash2 } from "lucide-react";

export const openingInputCls =
  "h-9 rounded-md border border-input bg-card px-3 text-sm shadow-sm dark:bg-input/30";

export const openingErrCls = "border-rose-500 focus-visible:ring-rose-500/40";

export const openingBranchLabel = (b: FaSrBranch) => b.mtl_shop_no?.trim() || b.name;

export const OPENING_METALS = [
  { value: "diamond", label: "Diamond" },
  { value: "platinum", label: "Platinum" },
  { value: "gold", label: "Gold" },
  { value: "gold-ac", label: "AC Gold" },
  { value: "gold-nk", label: "Shan Shan NK" },
  { value: "accessories", label: "Accessories" },
] as const;

export const OPENING_BOOKS = [
  { value: "cash_book", label: "Cash Book" },
  { value: "director_office_book", label: "Director Office Book" },
] as const;

export function openingToday() {
  return new Date().toLocaleDateString("en-CA");
}

export function openingBookLabel(value: string | null | undefined) {
  return OPENING_BOOKS.find((book) => book.value === value)?.label ?? value ?? "—";
}

export function OpeningTh({
  label,
  right,
  center,
  sticky,
  className,
}: {
  label: string;
  right?: boolean;
  center?: boolean;
  sticky?: boolean;
  className?: string;
}) {
  return (
    <TableHead
      className={cn(
        "whitespace-nowrap text-xs font-medium uppercase tracking-wide",
        right && "text-right",
        center && "text-center",
        sticky && "sticky right-0 bg-background",
        className,
      )}
    >
      {label}
    </TableHead>
  );
}

export function OpeningRowActions({
  onEdit,
  onDelete,
}: {
  onEdit: () => void;
  onDelete: () => void;
}) {
  return (
    <div className="flex items-center justify-center gap-1">
      <button
        type="button"
        className="rounded p-1.5 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
        title="Edit"
        onClick={onEdit}
      >
        <Pencil className="h-3.5 w-3.5" />
      </button>
      <button
        type="button"
        className="rounded p-1.5 text-muted-foreground transition-colors hover:bg-rose-500/10 hover:text-rose-500"
        title="Delete"
        onClick={onDelete}
      >
        <Trash2 className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}

export function OpeningField({
  label,
  error,
  children,
}: {
  label: string;
  error?: string;
  children: ReactNode;
}) {
  return (
    <div className="grid gap-1.5">
      <label className="text-sm font-medium">{label}</label>
      {children}
      {error ? <p className="text-[11px] text-rose-500">{error}</p> : null}
    </div>
  );
}
