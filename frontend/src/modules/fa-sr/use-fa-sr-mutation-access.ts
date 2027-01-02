"use client";

import { useMemo } from "react";
import { useAuthStore } from "@/lib/auth-store";

export type FaSrMutationModule =
  | "diamond_stock"
  | "platinum_stock"
  | "gold_stock"
  | "accessories_stock"
  | "sales_invoices"
  | "purchase_vouchers"
  | "sale_advance"
  | "account_receivable"
  | "journal"
  | "advance_payment"
  | "opening_balance";

/** Soft-delete, restore, bulk delete, and force-delete (when backend allows). */
export function useFaSrCanMutate(module: FaSrMutationModule): boolean {
  const authUser = useAuthStore((s) => s.user);

  return useMemo(() => {
    if (authUser?.is_super_admin) return true;
    const perms = authUser?.permissions ?? [];
    return (
      perms.includes(`fa_sr.${module}.view`) ||
      perms.includes(`fa_sr.${module}.update`) ||
      perms.includes(`fa_sr.${module}.delete`)
    );
  }, [authUser, module]);
}