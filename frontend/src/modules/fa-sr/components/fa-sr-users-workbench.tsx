"use client";

import { useEffect, useMemo, useState } from "react";
import {
  useFaSrBranches,
  useFaSrUserMutations,
  useFaSrUsers,
  type FaSrUserFilters,
} from "@/modules/fa-sr/hooks";
import type { FaSrBranch, FaSrUser } from "@/modules/fa-sr/types";
import {
  FaSrUserDrawer,
  type FaSrUserDrawerRequest,
} from "@/modules/fa-sr/components/fa-sr-user-drawer";
import { useFaSrPreviewStore } from "@/modules/fa-sr/fa-sr-preview-store";
import {
  useInventoryBranchScope,
  useScopedBranchOptions,
} from "@/modules/fa-sr/use-inventory-branch-scope";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { FilterBar, FilterField } from "@/components/layout/filter-bar";
import { PageHeader } from "@/components/layout/page-header";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { useConfirm } from "@/components/ui/confirm-dialog";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Eye,
  Loader2,
  LogIn,
  Pencil,
  Plus,
  Store,
  Trash2,
  UserRound,
  Users,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { tStatic } from "@/lib/i18n/i18n-store";
import { toast } from "sonner";

const inputCls =
  "h-9 rounded-md border border-input bg-card px-3 text-sm shadow-sm dark:bg-input/30";

const branchLabel = (b: FaSrBranch) => b.mtl_shop_no?.trim() || b.name;

export function FaSrUsersWorkbench() {
  const t = tStatic;
  const { lockedBranchId, isBranchLocked } = useInventoryBranchScope();
  const [filters, setFilters] = useState<FaSrUserFilters>({});
  const [searchText, setSearchText] = useState("");
  const [drawerReq, setDrawerReq] = useState<FaSrUserDrawerRequest | null>(null);
  const { confirm, confirmDialog } = useConfirm();
  const startPreview = useFaSrPreviewStore((s) => s.startPreview);

  useEffect(() => {
    if (lockedBranchId) {
      setFilters((f) => ({ ...f, branchId: lockedBranchId }));
    }
  }, [lockedBranchId]);

  useEffect(() => {
    const t = setTimeout(
      () => setFilters((f) => ({ ...f, search: searchText.trim() || undefined })),
      300,
    );
    return () => clearTimeout(t);
  }, [searchText]);

  const filtersActive =
    searchText.trim() !== "" ||
    !!filters.role ||
    !!filters.status ||
    (!isBranchLocked && !!filters.branchId);

  const resetFilters = () => {
    setSearchText("");
    setFilters(isBranchLocked && lockedBranchId ? { branchId: lockedBranchId } : {});
  };

  const { data, loading, refetch } = useFaSrUsers(filters);
  const { data: branches } = useFaSrBranches();
  const { deleteUser } = useFaSrUserMutations();

  const masterBranchOptions = useMemo(
    () =>
      (branches ?? []).map((b) => ({
        value: b.id,
        label: branchLabel(b),
        searchKeywords: `${b.name} ${b.code ?? ""} ${b.mtl_shop_no ?? ""}`,
      })),
    [branches],
  );
  const scopedBranchRows = useScopedBranchOptions(masterBranchOptions);
  const branchOptions = useMemo(
    () =>
      isBranchLocked
        ? scopedBranchRows
        : [
            { value: "all", label: "All Branches" },
            { value: "all_branches", label: "အားလုံး" },
            ...masterBranchOptions,
          ],
    [isBranchLocked, scopedBranchRows, masterBranchOptions],
  );

  const rows = data ?? [];

  const onDelete = async (u: FaSrUser) => {
    if (
      !(await confirm({
        title: `Delete ${u.name}?`,
        description: `${u.email} will be removed from F&A (SR) User Management. This does not affect global User Management.`,
        confirmText: "ဖျက်မည်",
        cancelText: "Cancel",
        variant: "destructive",
      }))
    ) {
      return;
    }
    const res = await deleteUser(u.id);
    if (res !== null) refetch();
  };

  const onImpersonate = (u: FaSrUser) => {
    startPreview(u);
    toast.success(`Previewing as ${u.name}`);
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title="အသုံးပြုသူများ"
        subtitle="အသုံးပြုသူများကို စီမံခန့်ခွဲပါ"
        actions={
          <Button
            type="button"
            onClick={() => setDrawerReq({ id: null, mode: "edit" })}
            className="gap-1.5"
          >
            <Plus className="h-4 w-4" />
            အသုံးပြုသူအသစ်ဖန်တီးမည်
          </Button>
        }
      />

      <FilterBar>
        <FilterField label="SEARCH" className="lg:col-span-4">
          <div className="relative">
            <Input
              className={cn(inputCls, "pl-3")}
              placeholder="Name / Email"
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
            />
          </div>
        </FilterField>
        <FilterField label="Role" className="lg:col-span-2">
          <SearchableSelect
            value={filters.role || "all"}
            onChange={(v) =>
              setFilters((f) => ({ ...f, role: v === "all" ? undefined : v }))
            }
            options={[
              { value: "all", label: "All" },
              { value: "administrator", label: "Administrator" },
              { value: "staff", label: "Staff" },
            ]}
            searchThreshold={99}
          />
        </FilterField>
        <FilterField label="Branch" className="lg:col-span-3">
          <SearchableSelect
            value={filters.branchId || (isBranchLocked ? "" : "all")}
            onChange={(v) =>
              setFilters((f) => ({
                ...f,
                branchId: v === "all" ? undefined : v,
              }))
            }
            options={branchOptions}
            searchThreshold={6}
            disabled={isBranchLocked}
          />
        </FilterField>
        <FilterField label="Status" className="lg:col-span-2">
          <SearchableSelect
            value={filters.status || "all"}
            onChange={(v) =>
              setFilters((f) => ({
                ...f,
                status: v === "all" ? undefined : v,
              }))
            }
            options={[
              { value: "all", label: "All" },
              { value: "active", label: "Active" },
              { value: "inactive", label: "Inactive" },
            ]}
            searchThreshold={99}
          />
        </FilterField>
        {filtersActive ? (
          <div className="flex items-center justify-end sm:col-span-2 lg:col-span-12">
            <button
              type="button"
              onClick={resetFilters}
              className="text-xs font-medium text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
            >
              {t("common.clearFilters")}
            </button>
          </div>
        ) : null}
      </FilterBar>

      <div className="overflow-hidden rounded-lg border border-border bg-card">
        <Table>
          <TableHeader>
            <TableRow className="bg-muted/40 hover:bg-muted/40">
              <TableHead className="text-xs font-medium uppercase tracking-wide">
                အမည်
              </TableHead>
              <TableHead className="text-xs font-medium uppercase tracking-wide">
                အီးမေးလ်
              </TableHead>
              <TableHead className="text-xs font-medium uppercase tracking-wide">
                အခန်းကဏ္ဍ
              </TableHead>
              <TableHead className="text-xs font-medium uppercase tracking-wide">
                ဆိုင်ခွဲ
              </TableHead>
              <TableHead className="text-xs font-medium uppercase tracking-wide">
                အခြေအနေ
              </TableHead>
              <TableHead className="text-xs font-medium uppercase tracking-wide text-right">
                လုပ်ဆောင်ချက်
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {loading ? (
              <TableRow>
                <TableCell colSpan={6} className="h-32 text-center text-muted-foreground">
                  <Loader2 className="mx-auto h-5 w-5 animate-spin" />
                </TableCell>
              </TableRow>
            ) : rows.length === 0 ? (
              <TableRow>
                <TableCell colSpan={6} className="h-32 text-center text-muted-foreground">
                  <Users className="mx-auto mb-2 h-8 w-8 opacity-40" />
                  No F&A (SR) users found
                </TableCell>
              </TableRow>
            ) : (
              rows.map((u) => {
                const isAdmin = u.role === "administrator";
                return (
                  <TableRow key={u.id}>
                    <TableCell>
                      <div className="flex items-center gap-2.5">
                        <div className="flex size-8 shrink-0 items-center justify-center rounded-full bg-sky-500/15 text-sky-600 dark:text-sky-400">
                          <UserRound className="h-4 w-4" />
                        </div>
                        <span className="font-medium text-foreground">{u.name}</span>
                      </div>
                    </TableCell>
                    <TableCell className="text-muted-foreground">{u.email}</TableCell>
                    <TableCell>
                      <Badge
                        variant="secondary"
                        className={cn(
                          "font-medium",
                          isAdmin
                            ? "bg-rose-500/15 text-rose-700 dark:text-rose-300"
                            : "bg-sky-500/15 text-sky-700 dark:text-sky-300",
                        )}
                      >
                        {isAdmin ? "Administrator" : "Staff"}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      {isAdmin || !u.branch_id ? (
                        <span className="text-sm text-foreground">အားလုံး</span>
                      ) : (
                        <Badge
                          variant="secondary"
                          className="gap-1 bg-emerald-500/15 font-medium text-emerald-700 dark:text-emerald-300"
                        >
                          <Store className="h-3 w-3" />
                          {u.branch_name || "—"}
                        </Badge>
                      )}
                    </TableCell>
                    <TableCell>
                      {u.is_active ? (
                        <Badge
                          variant="secondary"
                          className="gap-1.5 bg-emerald-500/15 font-medium text-emerald-700 dark:text-emerald-300"
                        >
                          <span className="size-1.5 rounded-full bg-emerald-500" />
                          အသက်ဝင်
                        </Badge>
                      ) : (
                        <Badge
                          variant="secondary"
                          className="gap-1.5 bg-slate-500/15 font-medium text-slate-600 dark:text-slate-300"
                        >
                          <span className="size-1.5 rounded-full bg-slate-400" />
                          Inactive
                        </Badge>
                      )}
                    </TableCell>
                    <TableCell>
                      <div className="flex flex-wrap items-center justify-end gap-1.5">
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          className="h-8 border-sky-500/30 bg-sky-500/10 text-sky-700 hover:bg-sky-500/15 dark:text-sky-300"
                          onClick={() => setDrawerReq({ id: u.id, mode: "view" })}
                        >
                          <Eye className="mr-1 h-3.5 w-3.5" />
                          ကြည့်ရှုမည်
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          className="h-8 border-amber-500/30 bg-amber-500/10 text-amber-700 hover:bg-amber-500/15 dark:text-amber-300"
                          onClick={() => setDrawerReq({ id: u.id, mode: "edit" })}
                        >
                          <Pencil className="mr-1 h-3.5 w-3.5" />
                          ပြင်ဆင်မည်
                        </Button>
                        {!isAdmin ? (
                          <>
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              className="h-8 border-indigo-500/30 bg-indigo-500/10 text-indigo-700 hover:bg-indigo-500/15 dark:text-indigo-300"
                              onClick={() => onImpersonate(u)}
                            >
                              <LogIn className="mr-1 h-3.5 w-3.5" />
                              ဝင်ကြည့်မည်
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              className="h-8 border-rose-500/30 bg-rose-500/10 text-rose-700 hover:bg-rose-500/15 dark:text-rose-300"
                              onClick={() => void onDelete(u)}
                            >
                              <Trash2 className="mr-1 h-3.5 w-3.5" />
                              ဖျက်မည်
                            </Button>
                          </>
                        ) : null}
                      </div>
                    </TableCell>
                  </TableRow>
                );
              })
            )}
          </TableBody>
        </Table>
      </div>

      <FaSrUserDrawer
        request={drawerReq}
        onClose={() => setDrawerReq(null)}
        onSaved={refetch}
      />
      {confirmDialog}
    </div>
  );
}
