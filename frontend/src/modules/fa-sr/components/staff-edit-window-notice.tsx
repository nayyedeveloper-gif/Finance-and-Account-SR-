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
        "staff-edit-window-notice",
        isPastWindow
          ? "staff-edit-window-notice--closed"
          : "staff-edit-window-notice--open",
        className,
      )}
    >
      {disclaimer}
    </p>
  );
}
