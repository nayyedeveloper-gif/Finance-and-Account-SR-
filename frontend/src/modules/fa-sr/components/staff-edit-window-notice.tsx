"use client";

import { useStaffEditWindow } from "@/modules/fa-sr/use-staff-edit-window";
import { cn } from "@/lib/utils";

/** Banner showing staff the last editable date (or that editing has closed). */
export function StaffEditWindowNotice({
  createdAt,
  className,
}: {
  createdAt: string | null | undefined;
  className?: string;
}) {
  const { disclaimer, isPastWindow, isStaffRestricted } =
    useStaffEditWindow(createdAt);

  if (!isStaffRestricted || !disclaimer || !createdAt) return null;

  return (
    <p
      className={cn(
        "rounded-md border px-3 py-2 text-xs leading-relaxed",
        isPastWindow
          ? "border-amber-400 bg-amber-50 text-amber-900 dark:border-amber-400/70 dark:bg-amber-500/20 dark:text-amber-200"
          : "border-sky-400 bg-sky-50 text-sky-900 dark:border-sky-400/70 dark:bg-sky-500/20 dark:text-sky-200",
        className,
      )}
    >
      {disclaimer}
    </p>
  );
}
