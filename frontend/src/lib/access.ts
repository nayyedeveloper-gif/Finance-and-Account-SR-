"use client";

import { useAuthStore } from "@/lib/auth-store";

/**
 * Branch scope of the signed-in user.
 * `locked` + `branchId` are set for shop accounts (branch_scope !== 'ALL')
 * so filter bars and create drawers can pin + disable the branch select.
 */
export function useBranchScope() {
  const user = useAuthStore((s) => s.user);
  const scope = user?.branch_scope ?? "ALL";
  const locked = !!user && !user.is_super_admin && scope !== "ALL";

  return {
    locked,
    branchId: locked ? scope : "",
    branchName: locked ? user?.branch_scope_name ?? null : null,
  };
}

/** Permission check against the current user's effective permissions. */
export function useCan(permission: string | string[]): boolean {
  const user = useAuthStore((s) => s.user);
  if (!user) return false;
  if (user.is_super_admin) return true;
  const perms = user.permissions ?? [];
  const required = Array.isArray(permission) ? permission : [permission];
  return required.some((p) => perms.includes(p));
}
