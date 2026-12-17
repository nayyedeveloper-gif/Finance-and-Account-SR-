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
          ? "border-amber-500/40 bg-amber-500/10 text-amber-950 dark:text-amber-100"
          : "border-sky-500/30 bg-sky-500/10 text-sky-950 dark:text-sky-100",
        className,
      )}
    >
      {disclaimer}
    </p>
  );
}
