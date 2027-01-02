"use client";

import { useMemo } from "react";
import { useAuthStore } from "@/lib/auth-store";
import { useFaSrPreviewStore } from "@/modules/fa-sr/fa-sr-preview-store";

/** Edit access is permission-based; no calendar-day window for staff. */
export function useStaffEditWindow(_createdAt: string | null | undefined) {
  const authUser = useAuthStore((s) => s.user);
  const previewUser = useFaSrPreviewStore((s) => s.previewUser);

  return useMemo(() => {
    const canEdit = !!authUser || !!previewUser;

    return {
      canEdit,
      isPastWindow: false,
      lastEditableDate: null,
      disclaimer: null,
      isStaffRestricted: false,
    };
  }, [authUser, previewUser]);
}