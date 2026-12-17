"use client";

import { useMemo } from "react";
import { useAuthStore } from "@/lib/auth-store";
import { useFaSrPreviewStore } from "@/modules/fa-sr/fa-sr-preview-store";

/** Local calendar Y-m-d for a Date / ISO string. */
function toLocalDateString(value: Date | string | null | undefined): string | null {
  if (value == null || value === "") return null;
  const d = typeof value === "string" ? new Date(value) : value;
  if (Number.isNaN(d.getTime())) return null;
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

/** Add one calendar day to a Y-m-d string. */
function addOneDay(ymd: string): string {
  const [y, m, d] = ymd.split("-").map(Number);
  const next = new Date(y, m - 1, d);
  next.setDate(next.getDate() + 1);
  return toLocalDateString(next)!;
}

function todayLocal(): string {
  return toLocalDateString(new Date())!;
}

/**
 * Staff may edit through the calendar day after creation
 * (created 17 → editable all of 18; locked from 19). Admins unrestricted.
 */
export function useStaffEditWindow(createdAt: string | null | undefined) {
  const authUser = useAuthStore((s) => s.user);
  const previewUser = useFaSrPreviewStore((s) => s.previewUser);

  return useMemo(() => {
    const isAdminPreview =
      !!previewUser && previewUser.role === "administrator";
    const isStaffPreview =
      !!previewUser && previewUser.role === "staff";
    const isSuperAdmin = !!authUser?.is_super_admin && !previewUser;

    const unrestricted = isSuperAdmin || isAdminPreview;
    // Logged-in staff, or previewing as staff → date window applies.
    const isStaff =
      isStaffPreview ||
      (!!authUser && !authUser.is_super_admin && !previewUser);

    const createdDay = toLocalDateString(createdAt);
    const lastEditableDate = createdDay ? addOneDay(createdDay) : null;
    const today = todayLocal();
    const isPastWindow =
      !!isStaff &&
      !!lastEditableDate &&
      today > lastEditableDate;

    const canEdit = unrestricted || !isStaff || !isPastWindow;

    const disclaimer =
      lastEditableDate && isStaff
        ? isPastWindow
          ? `Editing closed after ${lastEditableDate}. Only an administrator can change this record now.`
          : `Staff can edit this record until ${lastEditableDate}.`
        : null;

    return {
      canEdit,
      isPastWindow,
      lastEditableDate,
      disclaimer,
      isStaffRestricted: isStaff,
    };
  }, [authUser, previewUser, createdAt]);
}
