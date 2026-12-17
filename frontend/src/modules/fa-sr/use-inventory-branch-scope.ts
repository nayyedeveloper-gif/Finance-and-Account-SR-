"use client";

import { useMemo } from "react";
import { useAuthStore } from "@/lib/auth-store";
import { useFaSrPreviewStore } from "@/modules/fa-sr/fa-sr-preview-store";

/**
 * Branch-scoped staff (real login or F&A Preview) must only see their assigned
 * STOCK BRANCH. Administrators / super-admins keep the full branch filter.
 */
export function useInventoryBranchScope() {
  const authUser = useAuthStore((s) => s.user);
  const previewUser = useFaSrPreviewStore((s) => s.previewUser);

  return useMemo(() => {
    if (previewUser) {
      if (previewUser.role === "staff" && previewUser.branch_id) {
        return {
          lockedBranchId: previewUser.branch_id,
          lockedBranchLabel: previewUser.branch_name,
          isBranchLocked: true as const,
        };
      }
      return {
        lockedBranchId: null as string | null,
        lockedBranchLabel: null as string | null,
        isBranchLocked: false as const,
      };
    }

    if (authUser && !authUser.is_super_admin && authUser.branch_id) {
      return {
        lockedBranchId: authUser.branch_id,
        lockedBranchLabel: null as string | null,
        isBranchLocked: true as const,
      };
    }

    return {
      lockedBranchId: null as string | null,
      lockedBranchLabel: null as string | null,
      isBranchLocked: false as const,
    };
  }, [authUser, previewUser]);
}

type BranchOption = { value: string; label: string; searchKeywords?: string };

/** Narrow branch select options to the locked shop for staff. */
export function useScopedBranchOptions(options: BranchOption[]): BranchOption[] {
  const { lockedBranchId, lockedBranchLabel, isBranchLocked } =
    useInventoryBranchScope();

  return useMemo(() => {
    if (!isBranchLocked || !lockedBranchId) return options;
    const filtered = options.filter((o) => o.value === lockedBranchId);
    if (filtered.length > 0) return filtered;
    return [
      {
        value: lockedBranchId,
        label: lockedBranchLabel?.trim() || lockedBranchId,
      },
    ];
  }, [options, isBranchLocked, lockedBranchId, lockedBranchLabel]);
}
