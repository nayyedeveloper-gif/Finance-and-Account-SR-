import { useCallback, useMemo, useState } from "react";
import { api, ApiError } from "@/lib/api";
import { getApiUrl } from "@/lib/api-url";
import { getAuthToken } from "@/lib/auth-token";
import { useApi, useApiMutation } from "@/lib/use-api";
import { useInventoryBranchScope } from "@/modules/fa-sr/use-inventory-branch-scope";
import { purchaseJewelleryToInvoiceMetal } from "@/modules/fa-sr/jewellery-type-config";
import type {
  FaSrAccountReceivable,
  FaSrAccountReceivableInput,
  FaSrVoucher,
  FaSrVoucherInput,
  FaSrVoucherKind,
  FaSrAccountingMaster,
  FaSrAccountingMasterInput,
  FaSrAccountingMasterKind,
  FaSrArReceiptInput,
  FaSrBranch,
  FaSrBranchInput,
  FaSrDensity,
  FaSrDensityInput,
  FaSrItemCategory,
  FaSrItemCategoryInput,
  FaSrItemType,
  FaSrItemTypeInput,
  FaSrItemGroup,
  FaSrItemGroupInput,
  FaSrItemMaster,
  FaSrItemMasterInput,
  FaSrProductionType,
  FaSrProductionTypeInput,
  FaSrColorType,
  FaSrColorTypeInput,
  FaSrSmithName,
  FaSrSmithNameInput,
  FaSrDiamondAdjustment,
  FaSrDiamondAdjustmentInput,
  FaSrDiamondAdjustmentLookup,
  FaSrDiamondInventory,
  FaSrDiamondInventoryInput,
  FaSrDiamondInventoryLookup,
  FaSrInventoryTransferInput,
  FaSrInventorySaleInput,
  FaSrStockMovement,
  FaSrDiamondStockTransfer,
  FaSrGiaPrice,
  FaSrGiaPriceInput,
  FaSrGiaPriceLookup,
  FaSrLookupKind,
  FaSrMasterLookup,
  FaSrMasterLookupInput,
  FaSrPlatinumAdjustment,
  FaSrPlatinumAdjustmentInput,
  FaSrPlatinumAdjustmentLookup,
  FaSrPlatinumInventory,
  FaSrPlatinumInventoryInput,
  FaSrPlatinumInventoryLookup,
  FaSrPlatinumStockTransfer,
  FaSrGoldAdjustment,
  FaSrGoldAdjustmentInput,
  FaSrGoldAdjustmentLookup,
  FaSrGoldInventory,
  FaSrGoldInventoryInput,
  FaSrGoldInventoryLookup,
  FaSrInventoryImportPreflight,
  FaSrInventoryMasterResolution,
  FaSrGoldStockTransfer,
  FaSrGoldAcInventory,
  FaSrGoldAcInventoryInput,
  FaSrGoldAcStockTransfer,
  FaSrGoldAcReportPayload,
  FaSrGoldNkInventory,
  FaSrGoldNkInventoryInput,
  FaSrGoldNkStockTransfer,
  FaSrGoldNkReportPayload,
  FaSrGoldNkRangeReportPayload,
  FaSrRepair,
  FaSrRepairFinishedPayload,
  FaSrRepairInput,
  FaSrAccessoryBalanceRow,
  FaSrAccessoryDocument,
  FaSrAccessoryDocumentInput,
  FaSrAccessoryItem,
  FaSrRepairItemCode,
  FaSrRepairLookup,
  FaSrJewelleryType,
  FaSrPurchaseJewelleryType,
  FaSrEmployeeLookup,
  FaSrPurchaseInvoiceLookup,
  FaSrPurchaseVoucher,
  FaSrPurchaseVoucherInput,
  FaSrLedgerBookType,
  FaSrLedgerEntryInput,
  FaSrLedgerRegister,
  FaSrOpeningBalance,
  FaSrOpeningBalanceInput,
  FaSrOpeningBalanceList,
  FaSrOpeningStockList,
  FaSrOpeningStockInput,
  FaSrOpeningStockRow,
  FaSrOpeningAdvance,
  FaSrOpeningAdvanceInput,
  FaSrOpeningAdvanceList,
  FaSrOpeningSaleAdvance,
  FaSrOpeningSaleAdvanceInput,
  FaSrOpeningSaleAdvanceList,
  FaSrInvoiceMetal,
  FaSrSaleItemLookup,
  FaSrSalesInvoice,
  FaSrSalesInvoiceInput,
  FaSrSaleAdvanceInput,
  FaSrSaleAdvanceRefundInput,
  FaSrSaleAdvanceVoucher,
  FaSrOpenSaleAdvance,
  FaSrJournal,
  FaSrJournalListRow,
  FaSrJournalInput,
  FaSrAdvancePayment,
  FaSrAdvancePaymentInput,
  FaSrAdvanceReceiptInput,
  FaSrAdvanceReceiptRow,
  FaSrDiamondReportPayload,
  FaSrGoldReportPayload,
  FaSrPlatinumReportPayload,
  FaSrSalesPerformancePayload,
  FaSrUser,
  FaSrUserInput,
} from "@/modules/fa-sr/types";
import { toast } from "sonner";

type FileFormat = "xlsx" | "csv";

async function saveDownloadedFile(res: Response, fallbackName: string) {
  const cd = res.headers.get("content-disposition") || "";
  const match = cd.match(/filename\*?=(?:UTF-8''|")?([^\";]+)"?/i);
  const filename =
    (match?.[1] ? decodeURIComponent(match[1]) : null) || fallbackName;
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function useMasterFileIo(path: string, fallbackName: string) {
  const [busy, setBusy] = useState(false);

  const download = useCallback(
    async (endpoint: string, filename: string, success: string) => {
      setBusy(true);
      try {
        const token = getAuthToken();
        const res = await fetch(`${getApiUrl()}${endpoint}`, {
          headers: {
            Accept: "application/octet-stream",
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
          cache: "no-store",
        });
        if (!res.ok) {
          const data = await res.json().catch(() => null);
          throw new Error(data?.message || `Download failed (${res.status})`);
        }
        await saveDownloadedFile(res, filename);
        toast.success(success);
      } catch (e) {
        toast.error(e instanceof Error ? e.message : "Download failed");
      } finally {
        setBusy(false);
      }
    },
    [],
  );

  const downloadTemplate = useCallback(
    () => download(`${path}/template`, `${fallbackName}-template.xlsx`, "Template downloaded"),
    [download, fallbackName, path],
  );

  const exportFile = useCallback(
    (format: FileFormat, extraQuery: Record<string, string> = {}) => {
      const qs = new URLSearchParams({ format, ...extraQuery });
      return download(
        `${path}/export?${qs.toString()}`,
        `${fallbackName}.${format}`,
        `Exported ${format.toUpperCase()}`,
      );
    },
    [download, fallbackName, path],
  );

  const importErrorMessage = (error: unknown) => {
    if (!(error instanceof ApiError)) return "Import failed";
    const details = Object.entries(error.errors ?? {}).flatMap(([key, messages]) => {
      const row = key.match(/^rows\.(\d+)\.(.+)$/);
      const reason = messages.join(", ");
      if (!row) return [`${key}: ${reason}`];
      const field = row[2]
        .split(".")
        .map((part) => part.replace(/_/g, " "))
        .join(" · ");
      return [`Row ${row[1]} · ${field}: ${reason}`];
    });
    return details.length ? details.slice(0, 8).join("; ") : error.message;
  };

  const importFile = useCallback(
    async (
      file: File,
      extraFields: Record<string, string> = {},
      resolutions?: FaSrInventoryMasterResolution[],
    ) => {
      setBusy(true);
      try {
        const body = new FormData();
        body.append("file", file);
        for (const [key, value] of Object.entries(extraFields)) {
          body.append(key, value);
        }
        if (resolutions) body.append("resolutions", JSON.stringify(resolutions));
        const res = await api.post<{ imported: number; mode?: string }>(`${path}/import`, body);
        toast.success(res.message || `Imported ${res.data?.imported ?? 0} row(s)`);
        return res.data;
      } catch (e) {
        toast.error(importErrorMessage(e));
        return null;
      } finally {
        setBusy(false);
      }
    },
    [path],
  );

  const preflightImport = useCallback(
    async (file: File): Promise<FaSrInventoryImportPreflight | null> => {
      setBusy(true);
      try {
        const body = new FormData();
        body.append("file", file);
        const res = await api.post<FaSrInventoryImportPreflight>(`${path}/import/preflight`, body);
        return res.data;
      } catch (e) {
        toast.error(importErrorMessage(e));
        return null;
      } finally {
        setBusy(false);
      }
    },
    [path],
  );

  return { downloadTemplate, exportFile, importFile, preflightImport, busy };
}

/** Standalone xlsx/csv export for endpoints without template/import (vouchers, transfer history). */
export function useFaSrExport() {
  const [busy, setBusy] = useState(false);

  const exportFile = useCallback(
    async (
      endpoint: string,
      filename: string,
      extraQuery: Record<string, string | undefined> = {},
      format: "xlsx" | "csv" = "xlsx",
    ) => {
      const qs = new URLSearchParams({ format });
      for (const [key, value] of Object.entries(extraQuery)) {
        if (value) qs.set(key, value);
      }
      setBusy(true);
      try {
        const token = getAuthToken();
        const res = await fetch(`${getApiUrl()}${endpoint}?${qs.toString()}`, {
          headers: {
            Accept: "application/octet-stream",
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
          cache: "no-store",
        });
        if (!res.ok) {
          const data = await res.json().catch(() => null);
          throw new Error(data?.message || `Download failed (${res.status})`);
        }
        await saveDownloadedFile(res, `${filename}.${format}`);
        toast.success(`Exported ${format.toUpperCase()}`);
      } catch (e) {
        toast.error(e instanceof Error ? e.message : "Export failed");
      } finally {
        setBusy(false);
      }
    },
    [],
  );

  return { exportFile, busy };
}

export function useFaSrBranches(params: { search?: string; active?: "all" | "yes" | "no" | string } = {}) {
  const qs = new URLSearchParams();
  if (params.search) qs.set("search", params.search);
  if (params.active && params.active !== "all") qs.set("active", params.active);
  const query = qs.toString();

  return useApi<FaSrBranch[]>(`/fa-sr/branches${query ? `?${query}` : ""}`);
}

export function useFaSrBranchMutations() {
  const { mutate, loading } = useApiMutation();

  const createBranch = (input: FaSrBranchInput) =>
    mutate<FaSrBranch>("/fa-sr/branches", "POST", input, "Branch created");

  const updateBranch = (id: string, input: FaSrBranchInput) =>
    mutate<FaSrBranch>(`/fa-sr/branches/${id}`, "PUT", input, "Branch updated");

  const deleteBranch = (id: string) =>
    mutate<void>(`/fa-sr/branches/${id}`, "DELETE", undefined, "Branch deleted");

  return { createBranch, updateBranch, deleteBranch, loading };
}

export function useFaSrBranchImportExport() {
  const { downloadTemplate, exportFile, importFile, busy } = useMasterFileIo(
    "/fa-sr/branches",
    "branches",
  );

  const importBranches = (file: File, replace = false) =>
    importFile(file, { replace: replace ? "1" : "0" });

  return {
    downloadTemplate,
    exportBranches: exportFile,
    importBranches,
    busy,
  };
}

export function useFaSrAccountingMasters(
  kind: FaSrAccountingMasterKind,
  params: {
    search?: string;
    dr_cr?: string;
    statement?: string;
    account_type?: string;
    bank_name?: string;
  } = {},
) {
  const qs = new URLSearchParams();
  if (params.search) qs.set("search", params.search);
  if (params.dr_cr) qs.set("dr_cr", params.dr_cr);
  if (params.statement) qs.set("statement", params.statement);
  if (params.account_type) qs.set("account_type", params.account_type);
  if (params.bank_name) qs.set("bank_name", params.bank_name);
  const query = qs.toString();

  return useApi<FaSrAccountingMaster[]>(`/fa-sr/${kind}${query ? `?${query}` : ""}`);
}

export function useFaSrAccountingMasterMutations(kind: FaSrAccountingMasterKind) {
  const { mutate, loading } = useApiMutation();
  const path = `/fa-sr/${kind}`;
  const createAccount = (input: FaSrAccountingMasterInput) =>
    mutate<FaSrAccountingMaster>(path, "POST", input, "Account record created");
  const updateAccount = (id: string, input: FaSrAccountingMasterInput) =>
    mutate<FaSrAccountingMaster>(`${path}/${id}`, "PUT", input, "Account record updated");
  const deleteAccount = (id: string) =>
    mutate<void>(`${path}/${id}`, "DELETE", undefined, "Account record deleted");

  return { createAccount, updateAccount, deleteAccount, loading };
}

export function useFaSrAccountingMasterImportExport(kind: FaSrAccountingMasterKind) {
  return useMasterFileIo(`/fa-sr/${kind}`, kind);
}

export function useFaSrItemCategories(params: { search?: string } = {}) {
  const qs = new URLSearchParams();
  if (params.search) qs.set("search", params.search);
  const query = qs.toString();

  return useApi<FaSrItemCategory[]>(`/fa-sr/item-categories${query ? `?${query}` : ""}`);
}

export function useFaSrItemCategoryMutations() {
  const { mutate, loading } = useApiMutation();

  const createCategory = (input: FaSrItemCategoryInput) =>
    mutate<FaSrItemCategory>("/fa-sr/item-categories", "POST", input, "Item category created");

  const updateCategory = (id: string, input: FaSrItemCategoryInput) =>
    mutate<FaSrItemCategory>(`/fa-sr/item-categories/${id}`, "PUT", input, "Item category updated");

  const deleteCategory = (id: string) =>
    mutate<void>(`/fa-sr/item-categories/${id}`, "DELETE", undefined, "Item category deleted");

  return { createCategory, updateCategory, deleteCategory, loading };
}

export function useFaSrItemCategoryImportExport() {
  const { downloadTemplate, exportFile, importFile, busy } = useMasterFileIo(
    "/fa-sr/item-categories",
    "item-categories",
  );

  return {
    downloadTemplate,
    exportCategories: exportFile,
    importCategories: importFile,
    busy,
  };
}

export function useFaSrItemTypes(params: { search?: string } = {}) {
  const qs = new URLSearchParams();
  if (params.search) qs.set("search", params.search);
  const query = qs.toString();

  return useApi<FaSrItemType[]>(`/fa-sr/item-types${query ? `?${query}` : ""}`);
}

export function useFaSrItemTypeMutations() {
  const { mutate, loading } = useApiMutation();

  const createItemType = (input: FaSrItemTypeInput) =>
    mutate<FaSrItemType>("/fa-sr/item-types", "POST", input, "Item type created");

  const updateItemType = (id: string, input: FaSrItemTypeInput) =>
    mutate<FaSrItemType>(`/fa-sr/item-types/${id}`, "PUT", input, "Item type updated");

  const deleteItemType = (id: string) =>
    mutate<void>(`/fa-sr/item-types/${id}`, "DELETE", undefined, "Item type deleted");

  return { createItemType, updateItemType, deleteItemType, loading };
}

export function useFaSrItemTypeImportExport() {
  const { downloadTemplate, exportFile, importFile, busy } = useMasterFileIo(
    "/fa-sr/item-types",
    "item-types",
  );

  return {
    downloadTemplate,
    exportItemTypes: exportFile,
    importItemTypes: importFile,
    busy,
  };
}

export function useFaSrItemGroups(params: { search?: string } = {}) {
  const qs = new URLSearchParams();
  if (params.search) qs.set("search", params.search);
  const query = qs.toString();

  return useApi<FaSrItemGroup[]>(`/fa-sr/item-groups${query ? `?${query}` : ""}`);
}

export function useFaSrItemGroupMutations() {
  const { mutate, loading } = useApiMutation();

  const createItemGroup = (input: FaSrItemGroupInput) =>
    mutate<FaSrItemGroup>("/fa-sr/item-groups", "POST", input, "Item group created");

  const updateItemGroup = (id: string, input: FaSrItemGroupInput) =>
    mutate<FaSrItemGroup>(`/fa-sr/item-groups/${id}`, "PUT", input, "Item group updated");

  const deleteItemGroup = (id: string) =>
    mutate<void>(`/fa-sr/item-groups/${id}`, "DELETE", undefined, "Item group deleted");

  return { createItemGroup, updateItemGroup, deleteItemGroup, loading };
}

export function useFaSrItemGroupImportExport() {
  const { downloadTemplate, exportFile, importFile, busy } = useMasterFileIo(
    "/fa-sr/item-groups",
    "item-groups",
  );

  return {
    downloadTemplate,
    exportItemGroups: exportFile,
    importItemGroups: importFile,
    busy,
  };
}

export function useFaSrProductionTypes(params: { search?: string } = {}) {
  const qs = new URLSearchParams();
  if (params.search) qs.set("search", params.search);
  const query = qs.toString();

  return useApi<FaSrProductionType[]>(`/fa-sr/production-types${query ? `?${query}` : ""}`);
}

export function useFaSrProductionTypeMutations() {
  const { mutate, loading } = useApiMutation();

  const createProductionType = (input: FaSrProductionTypeInput) =>
    mutate<FaSrProductionType>(
      "/fa-sr/production-types",
      "POST",
      input,
      "Production type created",
    );

  const updateProductionType = (id: string, input: FaSrProductionTypeInput) =>
    mutate<FaSrProductionType>(
      `/fa-sr/production-types/${id}`,
      "PUT",
      input,
      "Production type updated",
    );

  const deleteProductionType = (id: string) =>
    mutate<void>(
      `/fa-sr/production-types/${id}`,
      "DELETE",
      undefined,
      "Production type deleted",
    );

  return { createProductionType, updateProductionType, deleteProductionType, loading };
}

export function useFaSrProductionTypeImportExport() {
  const { downloadTemplate, exportFile, importFile, busy } = useMasterFileIo(
    "/fa-sr/production-types",
    "production-types",
  );

  return {
    downloadTemplate,
    exportProductionTypes: exportFile,
    importProductionTypes: importFile,
    busy,
  };
}

export function useFaSrColorTypes(params: { search?: string } = {}) {
  const qs = new URLSearchParams();
  if (params.search) qs.set("search", params.search);
  const query = qs.toString();

  return useApi<FaSrColorType[]>(`/fa-sr/color-types${query ? `?${query}` : ""}`);
}

export function useFaSrColorTypeMutations() {
  const { mutate, loading } = useApiMutation();

  const createColorType = (input: FaSrColorTypeInput) =>
    mutate<FaSrColorType>("/fa-sr/color-types", "POST", input, "Color type created");

  const updateColorType = (id: string, input: FaSrColorTypeInput) =>
    mutate<FaSrColorType>(`/fa-sr/color-types/${id}`, "PUT", input, "Color type updated");

  const deleteColorType = (id: string) =>
    mutate<void>(`/fa-sr/color-types/${id}`, "DELETE", undefined, "Color type deleted");

  return { createColorType, updateColorType, deleteColorType, loading };
}

export function useFaSrColorTypeImportExport() {
  const { downloadTemplate, exportFile, importFile, busy } = useMasterFileIo(
    "/fa-sr/color-types",
    "color-types",
  );

  return {
    downloadTemplate,
    exportColorTypes: exportFile,
    importColorTypes: importFile,
    busy,
  };
}

export function useFaSrItemMasters(params: { search?: string } = {}) {
  const qs = new URLSearchParams();
  if (params.search) qs.set("search", params.search);
  const query = qs.toString();

  return useApi<FaSrItemMaster[]>(`/fa-sr/item-masters${query ? `?${query}` : ""}`);
}

export function useFaSrItemMasterMutations() {
  const { mutate, loading } = useApiMutation();

  const createItemMaster = (input: FaSrItemMasterInput) =>
    mutate<FaSrItemMaster>("/fa-sr/item-masters", "POST", input, "Item master created");

  const updateItemMaster = (id: string, input: FaSrItemMasterInput) =>
    mutate<FaSrItemMaster>(`/fa-sr/item-masters/${id}`, "PUT", input, "Item master updated");

  const deleteItemMaster = (id: string) =>
    mutate<void>(`/fa-sr/item-masters/${id}`, "DELETE", undefined, "Item master deleted");

  return { createItemMaster, updateItemMaster, deleteItemMaster, loading };
}

export async function lookupItemMaster(
  itemCode: string,
): Promise<FaSrItemMaster | null> {
  const code = itemCode.trim();
  if (!code) return null;
  try {
    const res = await api.get<FaSrItemMaster | null>(
      `/fa-sr/item-masters/lookup?item_code=${encodeURIComponent(code)}`,
    );
    return res.data ?? null;
  } catch {
    return null;
  }
}

export function useFaSrItemMasterImportExport() {
  const { downloadTemplate, exportFile, importFile, busy } = useMasterFileIo(
    "/fa-sr/item-masters",
    "item-masters",
  );

  return {
    downloadTemplate,
    exportItemMasters: exportFile,
    importItemMasters: importFile,
    busy,
  };
}

export function useFaSrGiaPrices(params: { search?: string } = {}) {
  const qs = new URLSearchParams();
  if (params.search) qs.set("search", params.search);
  const query = qs.toString();

  return useApi<FaSrGiaPrice[]>(`/fa-sr/gia-prices${query ? `?${query}` : ""}`);
}

export function useFaSrGiaPrice(id: string | null | undefined) {
  return useApi<FaSrGiaPrice>(id ? `/fa-sr/gia-prices/${id}` : null);
}

export function useFaSrGiaPriceMutations() {
  const { mutate, loading } = useApiMutation();

  const createGiaPrice = (input: Partial<FaSrGiaPriceInput>) =>
    mutate<FaSrGiaPrice>("/fa-sr/gia-prices", "POST", input, "");

  const updateGiaPrice = (id: string, input: Partial<FaSrGiaPriceInput>) =>
    mutate<FaSrGiaPrice>(`/fa-sr/gia-prices/${id}`, "PUT", input, "");

  const deleteGiaPrice = (id: string) =>
    mutate<void>(`/fa-sr/gia-prices/${id}`, "DELETE", undefined, "Row deleted");

  return { createGiaPrice, updateGiaPrice, deleteGiaPrice, loading };
}

export async function lookupGiaPriceInventory(
  itemCode: string,
): Promise<FaSrGiaPriceLookup | null> {
  const code = itemCode.trim();
  if (!code) return null;
  try {
    const res = await api.get<FaSrGiaPriceLookup | null>(
      `/fa-sr/gia-prices/lookup?item_code=${encodeURIComponent(code)}`,
    );
    return res.data ?? null;
  } catch {
    return null;
  }
}

export function useFaSrDiamondAdjustments(params: { search?: string } = {}) {
  const qs = new URLSearchParams();
  if (params.search) qs.set("search", params.search);
  const query = qs.toString();

  return useApi<FaSrDiamondAdjustment[]>(
    `/fa-sr/diamond-adjustments${query ? `?${query}` : ""}`,
  );
}

export function useFaSrDiamondAdjustment(id: string | null | undefined) {
  return useApi<FaSrDiamondAdjustment>(
    id ? `/fa-sr/diamond-adjustments/${id}` : null,
  );
}

export function useFaSrDiamondAdjustmentMutations() {
  const { mutate, loading } = useApiMutation();

  const createAdjustment = (input: Partial<FaSrDiamondAdjustmentInput>) =>
    mutate<FaSrDiamondAdjustment>("/fa-sr/diamond-adjustments", "POST", input, "");

  const updateAdjustment = (id: string, input: Partial<FaSrDiamondAdjustmentInput>) =>
    mutate<FaSrDiamondAdjustment>(`/fa-sr/diamond-adjustments/${id}`, "PUT", input, "");

  const deleteAdjustment = (id: string) =>
    mutate<void>(`/fa-sr/diamond-adjustments/${id}`, "DELETE", undefined, "Row deleted");

  return { createAdjustment, updateAdjustment, deleteAdjustment, loading };
}

export function useFaSrDiamondAdjustmentImportExport() {
  const { downloadTemplate, exportFile, importFile, busy } = useMasterFileIo(
    "/fa-sr/diamond-adjustments",
    "diamond-adjustment",
  );

  return {
    downloadTemplate,
    exportAdjustments: exportFile,
    importAdjustments: importFile,
    busy,
  };
}

export async function lookupDiamondAdjustmentOriginal(
  itemCode: string,
): Promise<FaSrDiamondAdjustmentLookup | null> {
  const code = itemCode.trim();
  if (!code) return null;
  try {
    const res = await api.get<FaSrDiamondAdjustmentLookup | null>(
      `/fa-sr/diamond-adjustments/lookup?item_code=${encodeURIComponent(code)}`,
    );
    return res.data ?? null;
  } catch {
    return null;
  }
}

export interface FaSrInventoryDeleteCheck {
  extra_movements_count: number;
  adjustments_count: number;
  gia_cards_count: number;
  is_last_row_for_code: boolean;
  deletable: boolean;
}

export async function fetchFaSrInventoryDeleteCheck(
  metal: 'diamond' | 'platinum' | 'gold' | 'gold-ac' | 'gold-nk',
  id: string,
): Promise<FaSrInventoryDeleteCheck> {
  const res = await api.get<FaSrInventoryDeleteCheck>(
    `/fa-sr/${metal}-inventories/${id}/delete-check`,
  );
  return res.data;
}

export interface FaSrInventoryBulkCheckItem extends FaSrInventoryDeleteCheck {
  id: string;
  item_code: string | null;
  out_type?: string | null;
  movement_types?: Record<string, number>;
}

export interface FaSrInventoryBulkDeleteResult {
  deleted: { id: string; item_code: string | null }[];
  skipped: FaSrInventoryBulkCheckItem[];
  force: boolean;
}

export async function fetchFaSrInventoryBulkDeleteCheck(
  metal: 'diamond' | 'platinum' | 'gold' | 'gold-ac' | 'gold-nk',
  ids: string[],
): Promise<FaSrInventoryBulkCheckItem[]> {
  const res = await api.post<{ items: FaSrInventoryBulkCheckItem[] }>(
    `/fa-sr/${metal}-inventories/bulk-delete-check`,
    { ids },
  );
  return res.data?.items ?? [];
}

export async function bulkDeleteFaSrInventories(
  metal: 'diamond' | 'platinum' | 'gold' | 'gold-ac' | 'gold-nk',
  ids: string[],
  force = false,
): Promise<FaSrInventoryBulkDeleteResult | null> {
  try {
    const res = await api.post<FaSrInventoryBulkDeleteResult>(
      `/fa-sr/${metal}-inventories/bulk-delete`,
      { ids, force },
    );
    return res.data ?? null;
  } catch (e) {
    toast.error(e instanceof ApiError ? e.message : "Bulk delete failed");
    return null;
  }
}

export interface FaSrInventoryBulkPurgeResult {
  deleted: { id: string; item_code: string | null }[];
}

/** Quiet per-row restore — bulk restore loops this without per-row toasts. */
export async function restoreFaSrInventory(
  metal: 'diamond' | 'platinum' | 'gold' | 'gold-ac' | 'gold-nk',
  id: string,
): Promise<boolean> {
  try {
    await api.post(`/fa-sr/${metal}-inventories/${id}/restore`);
    return true;
  } catch (e) {
    toast.error(e instanceof ApiError ? e.message : "Restore failed");
    return false;
  }
}

export async function permanentlyDeleteFaSrInventory(
  metal: 'diamond' | 'platinum' | 'gold' | 'gold-ac' | 'gold-nk',
  id: string,
): Promise<boolean> {
  try {
    await api.delete(`/fa-sr/${metal}-inventories/${id}/permanent`);
    return true;
  } catch (e) {
    toast.error(e instanceof ApiError ? e.message : "Permanent delete failed");
    return false;
  }
}

export async function bulkPermanentDeleteFaSrInventories(
  metal: 'diamond' | 'platinum' | 'gold' | 'gold-ac' | 'gold-nk',
  ids: string[],
): Promise<FaSrInventoryBulkPurgeResult | null> {
  try {
    const res = await api.post<FaSrInventoryBulkPurgeResult>(
      `/fa-sr/${metal}-inventories/bulk-permanent`,
      { ids },
    );
    return res.data ?? null;
  } catch (e) {
    toast.error(e instanceof ApiError ? e.message : "Permanent delete failed");
    return null;
  }
}

export type FaSrStockViewCounts = {
  in_stock: number;
  sold_out: number;
  transferred: number;
  transferred_out: number;
};

export type FaSrListPagination = {
  current_page: number;
  per_page: number;
  total: number;
  last_page: number;
};

export const FA_SR_INVENTORY_PAGE_SIZE = 150;

export function useFaSrDiamondInventories(
  params: {
    search?: string;
    branch?: string;
    branchId?: string;
    stockView?: "all" | "in_stock" | "sold_out" | "transferred" | "transferred_out" | "deleted";
    page?: number;
    perPage?: number;
    paginate?: boolean;
  } = {},
) {
  const qs = new URLSearchParams();
  if (params.search) qs.set("search", params.search);
  if (params.branch) qs.set("branch", params.branch);
  if (params.branchId) qs.set("branch_id", params.branchId);
  const apiView =
    params.stockView === "transferred_out"
      ? "all"
      : params.stockView && params.stockView !== "in_stock"
        ? params.stockView
        : "in_stock";
  qs.set("stock_view", apiView);
  if (params.paginate !== false) {
    qs.set("per_page", String(params.perPage ?? FA_SR_INVENTORY_PAGE_SIZE));
    qs.set("page", String(Math.max(1, params.page ?? 1)));
  }
  const query = qs.toString();

  const state = useApi<FaSrDiamondInventory[]>(
    `/fa-sr/diamond-inventories?${query}`,
  );
  const rawCounts = state.meta?.stock_view_counts;
  const stockViewCounts =
    rawCounts && typeof rawCounts === "object"
      ? (rawCounts as FaSrStockViewCounts)
      : null;
  const rawPage = state.meta?.pagination;
  const pagination =
    rawPage && typeof rawPage === "object"
      ? (rawPage as FaSrListPagination)
      : null;

  return { ...state, stockViewCounts, pagination };
}

/** In-stock rows from the metal's own inventory (item-code pickers on invoices). */
export function useFaSrMetalInventories(
  metal: FaSrInvoiceMetal,
  params: {
    branchId?: string;
    stockView?: "all" | "in_stock" | "sold_out" | "transferred" | "deleted";
  } = {},
) {
  const qs = new URLSearchParams();
  if (params.branchId) qs.set("branch_id", params.branchId);
  if (params.stockView && params.stockView !== "in_stock") {
    qs.set("stock_view", params.stockView);
  }
  const query = qs.toString();
  return useApi<
    Array<{
      item_code?: string | null;
      display_label?: string | null;
      density_prefix?: string | null;
      original_k?: number | null;
      original_p?: number | null;
      original_y?: number | null;
      original_gram?: number | null;
      closing_qty?: number | null;
      branch_id?: string | null;
      gold_price?: number | null;
    }>
  >(`/fa-sr/${metal}-inventories${query ? `?${query}` : ""}`);
}

/** Item codes currently present in Stock Inventory with closing qty > 0.
 *  Branch-scoped staff automatically get only their assigned STOCK BRANCH. */
export function useInStockItemCodes(metal: FaSrInvoiceMetal = "diamond") {
  const { lockedBranchId } = useInventoryBranchScope();
  const { data: inventories } = useFaSrMetalInventories(metal, {
    stockView: "in_stock",
    ...(lockedBranchId ? { branchId: lockedBranchId } : {}),
  });

  return useMemo(() => {
    const codes = new Set<string>();
    for (const row of inventories ?? []) {
      const code = row.item_code?.trim();
      if (code) codes.add(code);
    }
    return codes;
  }, [inventories]);
}

export function useFaSrDiamondInventoryMutations() {
  const { mutate, loading } = useApiMutation();

  const createInventory = (input: Partial<FaSrDiamondInventoryInput>) =>
    mutate<FaSrDiamondInventory>("/fa-sr/diamond-inventories", "POST", input, "");

  const purchaseInventory = (input: Partial<FaSrDiamondInventoryInput>) =>
    mutate<FaSrDiamondInventory>("/fa-sr/diamond-inventories/purchase", "POST", input, "Item registered and purchased");

  const transferInventory = (id: string, input: FaSrInventoryTransferInput) =>
    mutate<{ source: FaSrDiamondInventory; target: FaSrDiamondInventory; transfer_group: string }>(
      `/fa-sr/diamond-inventories/${id}/transfer`,
      "POST",
      input,
      "Item transferred",
    );

  const sellInventory = (id: string, input: FaSrInventorySaleInput) =>
    mutate<FaSrDiamondInventory>(
      `/fa-sr/diamond-inventories/${id}/sell`,
      "POST",
      input,
      "Item marked as sold/out",
    );

  const updateInventory = (id: string, input: Partial<FaSrDiamondInventoryInput>) =>
    mutate<FaSrDiamondInventory>(`/fa-sr/diamond-inventories/${id}`, "PUT", input, "");

  const deleteInventory = (id: string) =>
    mutate<void>(`/fa-sr/diamond-inventories/${id}`, "DELETE", undefined, "Row deleted");

  const restoreInventory = (id: string) =>
    mutate<FaSrDiamondInventory>(`/fa-sr/diamond-inventories/${id}/restore`, "POST", undefined, "Row restored");

  return { createInventory, purchaseInventory, transferInventory, sellInventory, updateInventory, deleteInventory, restoreInventory, loading };
}

export function useFaSrDiamondInventoryImportExport() {
  const { downloadTemplate, exportFile, importFile, preflightImport, busy } = useMasterFileIo(
    "/fa-sr/diamond-inventories",
    "diamond-inventory",
  );

  return {
    downloadTemplate,
    exportInventories: exportFile,
    importInventories: importFile,
    preflightImport,
    busy,
  };
}

export async function getDiamondInventoryMovements(id: string): Promise<FaSrStockMovement[]> {
  try {
    const res = await api.get<FaSrStockMovement[]>(`/fa-sr/diamond-inventories/${id}/movements`);
    return res.data ?? [];
  } catch {
    return [];
  }
}

export function useFaSrDiamondStockTransfers(
  params: {
    search?: string;
    branch?: string;
    from_branch?: string;
    to_branch?: string;
    direction?: "all" | "out" | "in";
    from_date?: string;
    to_date?: string;
  } = {},
) {
  const qs = new URLSearchParams();
  if (params.search) qs.set("search", params.search);
  if (params.branch) qs.set("branch", params.branch);
  if (params.from_branch) qs.set("from_branch", params.from_branch);
  if (params.to_branch) qs.set("to_branch", params.to_branch);
  if (params.direction && params.direction !== "all") qs.set("direction", params.direction);
  if (params.from_date) qs.set("from_date", params.from_date);
  if (params.to_date) qs.set("to_date", params.to_date);
  const query = qs.toString();

  return useApi<FaSrDiamondStockTransfer[]>(
    `/fa-sr/diamond-stock-transfers${query ? `?${query}` : ""}`,
  );
}

export async function lookupDiamondInventoryItem(
  itemCode: string,
): Promise<FaSrDiamondInventoryLookup | null> {
  const code = itemCode.trim();
  if (!code) return null;
  try {
    const res = await api.get<FaSrDiamondInventoryLookup | null>(
      `/fa-sr/diamond-inventories/lookup?item_code=${encodeURIComponent(code)}`,
    );
    return res.data ?? null;
  } catch {
    return null;
  }
}

export function useFaSrPlatinumStockTransfers(
  params: {
    search?: string;
    branch?: string;
    from_branch?: string;
    to_branch?: string;
    direction?: "all" | "out" | "in";
    from_date?: string;
    to_date?: string;
  } = {},
) {
  const qs = new URLSearchParams();
  if (params.search) qs.set("search", params.search);
  if (params.branch) qs.set("branch", params.branch);
  if (params.from_branch) qs.set("from_branch", params.from_branch);
  if (params.to_branch) qs.set("to_branch", params.to_branch);
  if (params.direction && params.direction !== "all") qs.set("direction", params.direction);
  if (params.from_date) qs.set("from_date", params.from_date);
  if (params.to_date) qs.set("to_date", params.to_date);
  const query = qs.toString();

  return useApi<FaSrPlatinumStockTransfer[]>(
    `/fa-sr/platinum-stock-transfers${query ? `?${query}` : ""}`,
  );
}

export function useFaSrPlatinumAdjustments(params: { search?: string } = {}) {
  const qs = new URLSearchParams();
  if (params.search) qs.set("search", params.search);
  const query = qs.toString();

  return useApi<FaSrPlatinumAdjustment[]>(
    `/fa-sr/platinum-adjustments${query ? `?${query}` : ""}`,
  );
}

export function useFaSrPlatinumAdjustment(id: string | null | undefined) {
  return useApi<FaSrPlatinumAdjustment>(
    id ? `/fa-sr/platinum-adjustments/${id}` : null,
  );
}

export function useFaSrPlatinumAdjustmentMutations() {
  const { mutate, loading } = useApiMutation();

  const createAdjustment = (input: Partial<FaSrPlatinumAdjustmentInput>) =>
    mutate<FaSrPlatinumAdjustment>("/fa-sr/platinum-adjustments", "POST", input, "");

  const updateAdjustment = (id: string, input: Partial<FaSrPlatinumAdjustmentInput>) =>
    mutate<FaSrPlatinumAdjustment>(`/fa-sr/platinum-adjustments/${id}`, "PUT", input, "");

  const deleteAdjustment = (id: string) =>
    mutate<void>(`/fa-sr/platinum-adjustments/${id}`, "DELETE", undefined, "Row deleted");

  return { createAdjustment, updateAdjustment, deleteAdjustment, loading };
}

export function useFaSrPlatinumAdjustmentImportExport() {
  const { downloadTemplate, exportFile, importFile, busy } = useMasterFileIo(
    "/fa-sr/platinum-adjustments",
    "platinum-adjustment",
  );

  return {
    downloadTemplate,
    exportAdjustments: exportFile,
    importAdjustments: importFile,
    busy,
  };
}

export async function lookupPlatinumAdjustmentOriginal(
  itemCode: string,
): Promise<FaSrPlatinumAdjustmentLookup | null> {
  const code = itemCode.trim();
  if (!code) return null;
  try {
    const res = await api.get<FaSrPlatinumAdjustmentLookup | null>(
      `/fa-sr/platinum-adjustments/lookup?item_code=${encodeURIComponent(code)}`,
    );
    return res.data ?? null;
  } catch {
    return null;
  }
}

export function useFaSrPlatinumInventories(
  params: {
    search?: string;
    branch?: string;
    branchId?: string;
    stockView?: "all" | "in_stock" | "sold_out" | "transferred" | "deleted";
  } = {},
) {
  const qs = new URLSearchParams();
  if (params.search) qs.set("search", params.search);
  if (params.branch) qs.set("branch", params.branch);
  if (params.branchId) qs.set("branch_id", params.branchId);
  if (params.stockView && params.stockView !== "in_stock") {
    qs.set("stock_view", params.stockView);
  }
  const query = qs.toString();

  return useApi<FaSrPlatinumInventory[]>(
    `/fa-sr/platinum-inventories${query ? `?${query}` : ""}`,
  );
}

export function useFaSrPlatinumInventoryMutations() {
  const { mutate, loading } = useApiMutation();

  const createInventory = (input: Partial<FaSrPlatinumInventoryInput>) =>
    mutate<FaSrPlatinumInventory>("/fa-sr/platinum-inventories", "POST", input, "");

  const purchaseInventory = (input: Partial<FaSrPlatinumInventoryInput>) =>
    mutate<FaSrPlatinumInventory>("/fa-sr/platinum-inventories/purchase", "POST", input, "Item registered and purchased");

  const transferInventory = (id: string, input: FaSrInventoryTransferInput) =>
    mutate<{ source: FaSrPlatinumInventory; target: FaSrPlatinumInventory; transfer_group: string }>(
      `/fa-sr/platinum-inventories/${id}/transfer`,
      "POST",
      input,
      "Item transferred",
    );

  const sellInventory = (id: string, input: FaSrInventorySaleInput) =>
    mutate<FaSrPlatinumInventory>(
      `/fa-sr/platinum-inventories/${id}/sell`,
      "POST",
      input,
      "Item marked as sold/out",
    );

  const updateInventory = (id: string, input: Partial<FaSrPlatinumInventoryInput>) =>
    mutate<FaSrPlatinumInventory>(`/fa-sr/platinum-inventories/${id}`, "PUT", input, "");

  const deleteInventory = (id: string) =>
    mutate<void>(`/fa-sr/platinum-inventories/${id}`, "DELETE", undefined, "Row deleted");

  const restoreInventory = (id: string) =>
    mutate<FaSrPlatinumInventory>(`/fa-sr/platinum-inventories/${id}/restore`, "POST", undefined, "Row restored");

  return { createInventory, purchaseInventory, transferInventory, sellInventory, updateInventory, deleteInventory, restoreInventory, loading };
}

export function useFaSrPlatinumInventoryImportExport() {
  const { downloadTemplate, exportFile, importFile, preflightImport, busy } = useMasterFileIo(
    "/fa-sr/platinum-inventories",
    "platinum-inventory",
  );

  return {
    downloadTemplate,
    exportInventories: exportFile,
    importInventories: importFile,
    preflightImport,
    busy,
  };
}

export async function getPlatinumInventoryMovements(id: string): Promise<FaSrStockMovement[]> {
  try {
    const res = await api.get<FaSrStockMovement[]>(`/fa-sr/platinum-inventories/${id}/movements`);
    return res.data ?? [];
  } catch {
    return [];
  }
}

export async function lookupPlatinumInventoryItem(
  itemCode: string,
): Promise<FaSrPlatinumInventoryLookup | null> {
  const code = itemCode.trim();
  if (!code) return null;
  try {
    const res = await api.get<FaSrPlatinumInventoryLookup | null>(
      `/fa-sr/platinum-inventories/lookup?item_code=${encodeURIComponent(code)}`,
    );
    return res.data ?? null;
  } catch {
    return null;
  }
}

export function useFaSrGoldStockTransfers(
  params: {
    search?: string;
    branch?: string;
    from_branch?: string;
    to_branch?: string;
    direction?: "all" | "out" | "in";
    from_date?: string;
    to_date?: string;
  } = {},
) {
  const qs = new URLSearchParams();
  if (params.search) qs.set("search", params.search);
  if (params.branch) qs.set("branch", params.branch);
  if (params.from_branch) qs.set("from_branch", params.from_branch);
  if (params.to_branch) qs.set("to_branch", params.to_branch);
  if (params.direction && params.direction !== "all") qs.set("direction", params.direction);
  if (params.from_date) qs.set("from_date", params.from_date);
  if (params.to_date) qs.set("to_date", params.to_date);
  const query = qs.toString();

  return useApi<FaSrGoldStockTransfer[]>(
    `/fa-sr/gold-stock-transfers${query ? `?${query}` : ""}`,
  );
}

export function useFaSrGoldAdjustments(params: { search?: string } = {}) {
  const qs = new URLSearchParams();
  if (params.search) qs.set("search", params.search);
  const query = qs.toString();

  return useApi<FaSrGoldAdjustment[]>(
    `/fa-sr/gold-adjustments${query ? `?${query}` : ""}`,
  );
}

export function useFaSrGoldAdjustment(id: string | null | undefined) {
  return useApi<FaSrGoldAdjustment>(
    id ? `/fa-sr/gold-adjustments/${id}` : null,
  );
}

export function useFaSrGoldAdjustmentMutations() {
  const { mutate, loading } = useApiMutation();

  const createAdjustment = (input: Partial<FaSrGoldAdjustmentInput>) =>
    mutate<FaSrGoldAdjustment>("/fa-sr/gold-adjustments", "POST", input, "");

  const updateAdjustment = (id: string, input: Partial<FaSrGoldAdjustmentInput>) =>
    mutate<FaSrGoldAdjustment>(`/fa-sr/gold-adjustments/${id}`, "PUT", input, "");

  const deleteAdjustment = (id: string) =>
    mutate<void>(`/fa-sr/gold-adjustments/${id}`, "DELETE", undefined, "Row deleted");

  return { createAdjustment, updateAdjustment, deleteAdjustment, loading };
}

export function useFaSrGoldAdjustmentImportExport() {
  const { downloadTemplate, exportFile, importFile, busy } = useMasterFileIo(
    "/fa-sr/gold-adjustments",
    "gold-adjustment",
  );

  return {
    downloadTemplate,
    exportAdjustments: exportFile,
    importAdjustments: importFile,
    busy,
  };
}

export async function lookupGoldAdjustmentOriginal(
  itemCode: string,
): Promise<FaSrGoldAdjustmentLookup | null> {
  const code = itemCode.trim();
  if (!code) return null;
  try {
    const res = await api.get<FaSrGoldAdjustmentLookup | null>(
      `/fa-sr/gold-adjustments/lookup?item_code=${encodeURIComponent(code)}`,
    );
    return res.data ?? null;
  } catch {
    return null;
  }
}

export function useFaSrGoldInventories(
  params: {
    search?: string;
    branch?: string;
    branchId?: string;
    stockView?: "all" | "in_stock" | "sold_out" | "transferred" | "deleted";
  } = {},
) {
  const qs = new URLSearchParams();
  if (params.search) qs.set("search", params.search);
  if (params.branch) qs.set("branch", params.branch);
  if (params.branchId) qs.set("branch_id", params.branchId);
  if (params.stockView && params.stockView !== "in_stock") {
    qs.set("stock_view", params.stockView);
  }
  const query = qs.toString();

  return useApi<FaSrGoldInventory[]>(
    `/fa-sr/gold-inventories${query ? `?${query}` : ""}`,
  );
}

export function useFaSrGoldInventoryMutations() {
  const { mutate, loading } = useApiMutation();

  const createInventory = (input: Partial<FaSrGoldInventoryInput>) =>
    mutate<FaSrGoldInventory>("/fa-sr/gold-inventories", "POST", input, "");

  const purchaseInventory = (input: Partial<FaSrGoldInventoryInput>) =>
    mutate<FaSrGoldInventory>("/fa-sr/gold-inventories/purchase", "POST", input, "Item registered and purchased");

  const transferInventory = (id: string, input: FaSrInventoryTransferInput) =>
    mutate<{ source: FaSrGoldInventory; target: FaSrGoldInventory; transfer_group: string }>(
      `/fa-sr/gold-inventories/${id}/transfer`,
      "POST",
      input,
      "Item transferred",
    );

  const sellInventory = (id: string, input: FaSrInventorySaleInput) =>
    mutate<FaSrGoldInventory>(
      `/fa-sr/gold-inventories/${id}/sell`,
      "POST",
      input,
      "Item marked as sold/out",
    );

  const updateInventory = (id: string, input: Partial<FaSrGoldInventoryInput>) =>
    mutate<FaSrGoldInventory>(`/fa-sr/gold-inventories/${id}`, "PUT", input, "");

  const deleteInventory = (id: string) =>
    mutate<void>(`/fa-sr/gold-inventories/${id}`, "DELETE", undefined, "Row deleted");

  const restoreInventory = (id: string) =>
    mutate<FaSrGoldInventory>(`/fa-sr/gold-inventories/${id}/restore`, "POST", undefined, "Row restored");

  return { createInventory, purchaseInventory, transferInventory, sellInventory, updateInventory, deleteInventory, restoreInventory, loading };
}

export function useFaSrGoldInventoryImportExport() {
  const { downloadTemplate, exportFile, importFile, preflightImport, busy } = useMasterFileIo(
    "/fa-sr/gold-inventories",
    "gold-inventory",
  );

  return {
    downloadTemplate,
    exportInventories: exportFile,
    importInventories: importFile,
    preflightImport,
    busy,
  };
}

export async function getGoldInventoryMovements(id: string): Promise<FaSrStockMovement[]> {
  try {
    const res = await api.get<FaSrStockMovement[]>(`/fa-sr/gold-inventories/${id}/movements`);
    return res.data ?? [];
  } catch {
    return [];
  }
}

export async function getGoldAcInventoryMovements(id: string): Promise<FaSrStockMovement[]> {
  try {
    const res = await api.get<FaSrStockMovement[]>(`/fa-sr/gold-ac-inventories/${id}/movements`);
    return res.data ?? [];
  } catch {
    return [];
  }
}

export async function getGoldNkInventoryMovements(id: string): Promise<FaSrStockMovement[]> {
  try {
    const res = await api.get<FaSrStockMovement[]>(`/fa-sr/gold-nk-inventories/${id}/movements`);
    return res.data ?? [];
  } catch {
    return [];
  }
}

export async function lookupGoldInventoryItem(
  itemCode: string,
): Promise<FaSrGoldInventoryLookup | null> {
  const code = itemCode.trim();
  if (!code) return null;
  try {
    const res = await api.get<FaSrGoldInventoryLookup | null>(
      `/fa-sr/gold-inventories/lookup?item_code=${encodeURIComponent(code)}`,
    );
    return res.data ?? null;
  } catch {
    return null;
  }
}

export function useFaSrSmithNames(params: { search?: string } = {}) {
  const qs = new URLSearchParams();
  if (params.search) qs.set("search", params.search);
  const query = qs.toString();

  return useApi<FaSrSmithName[]>(`/fa-sr/smith-names${query ? `?${query}` : ""}`);
}

export function useFaSrSmithNameMutations() {
  const { mutate, loading } = useApiMutation();

  const createSmithName = (input: FaSrSmithNameInput) =>
    mutate<FaSrSmithName>("/fa-sr/smith-names", "POST", input, "Smith name created");

  const updateSmithName = (id: string, input: FaSrSmithNameInput) =>
    mutate<FaSrSmithName>(`/fa-sr/smith-names/${id}`, "PUT", input, "Smith name updated");

  const deleteSmithName = (id: string) =>
    mutate<void>(`/fa-sr/smith-names/${id}`, "DELETE", undefined, "Smith name deleted");

  return { createSmithName, updateSmithName, deleteSmithName, loading };
}

export function useFaSrSmithNameImportExport() {
  const { downloadTemplate, exportFile, importFile, busy } = useMasterFileIo(
    "/fa-sr/smith-names",
    "smith-names",
  );

  return {
    downloadTemplate,
    exportSmithNames: exportFile,
    importSmithNames: importFile,
    busy,
  };
}

export function useFaSrDensities(params: { search?: string } = {}) {
  const qs = new URLSearchParams();
  if (params.search) qs.set("search", params.search);
  const query = qs.toString();

  return useApi<FaSrDensity[]>(`/fa-sr/densities${query ? `?${query}` : ""}`);
}

export function useFaSrDensityMutations() {
  const { mutate, loading } = useApiMutation();

  const createDensity = (input: FaSrDensityInput) =>
    mutate<FaSrDensity>("/fa-sr/densities", "POST", input, "Density created");

  const updateDensity = (id: string, input: FaSrDensityInput) =>
    mutate<FaSrDensity>(`/fa-sr/densities/${id}`, "PUT", input, "Density updated");

  const deleteDensity = (id: string) =>
    mutate<void>(`/fa-sr/densities/${id}`, "DELETE", undefined, "Density deleted");

  return { createDensity, updateDensity, deleteDensity, loading };
}

export function useFaSrDensityImportExport() {
  const { downloadTemplate, exportFile, importFile, busy } = useMasterFileIo(
    "/fa-sr/densities",
    "densities",
  );

  return {
    downloadTemplate,
    exportDensities: exportFile,
    importDensities: importFile,
    busy,
  };
}

export function useFaSrMasterLookups(
  kind: FaSrLookupKind,
  params: { search?: string; active?: "all" | "yes" | "no" } = {},
) {
  const qs = new URLSearchParams();
  if (params.search) qs.set("search", params.search);
  if (params.active && params.active !== "all") qs.set("active", params.active);
  const query = qs.toString();
  const path = `/fa-sr/${encodeURIComponent(kind)}`;

  return useApi<FaSrMasterLookup[]>(`${path}${query ? `?${query}` : ""}`);
}

export function useFaSrMasterLookupMutations(kind: FaSrLookupKind) {
  const { mutate, loading } = useApiMutation();
  const path = `/fa-sr/${encodeURIComponent(kind)}`;

  const createLookup = (input: FaSrMasterLookupInput) =>
    mutate<FaSrMasterLookup>(path, "POST", input, "Lookup created");

  const updateLookup = (id: string, input: FaSrMasterLookupInput) =>
    mutate<FaSrMasterLookup>(`${path}/${id}`, "PUT", input, "Lookup updated");

  const deleteLookup = (id: string) =>
    mutate<void>(`${path}/${id}`, "DELETE", undefined, "Lookup deleted");

  return { createLookup, updateLookup, deleteLookup, loading };
}

export function useFaSrMasterLookupImportExport(kind: FaSrLookupKind, fallbackName: string) {
  const { downloadTemplate, exportFile, importFile, busy } = useMasterFileIo(
    `/fa-sr/${encodeURIComponent(kind)}`,
    fallbackName,
  );

  return {
    downloadTemplate,
    exportLookups: exportFile,
    importLookups: importFile,
    busy,
  };
}

export interface SalesInvoiceFilters {
  search?: string;
  branchId?: string;
  channel?: string;
  operationGroup?: string;
  dateFrom?: string;
  dateTo?: string;
  metal?: FaSrInvoiceMetal;
}

export function useFaSrSalesInvoices(filters: SalesInvoiceFilters = {}) {
  const qs = new URLSearchParams();
  if (filters.metal) qs.set("metal", filters.metal);
  if (filters.search) qs.set("search", filters.search);
  if (filters.branchId) qs.set("branch_id", filters.branchId);
  if (filters.channel && filters.channel !== "all") qs.set("channel", filters.channel);
  if (filters.operationGroup && filters.operationGroup !== "all") {
    qs.set("operation_group", filters.operationGroup);
  }
  if (filters.dateFrom) qs.set("date_from", filters.dateFrom);
  if (filters.dateTo) qs.set("date_to", filters.dateTo);
  const query = qs.toString();
  return useApi<FaSrSalesInvoice[]>(`/fa-sr/sales-invoices${query ? `?${query}` : ""}`);
}

export function useFaSrSalesInvoice(id: string | null) {
  return useApi<FaSrSalesInvoice>(id ? `/fa-sr/sales-invoices/${id}` : null);
}

export function useFaSrSalesInvoiceBookTypes() {
  return useApi<string[]>("/fa-sr/sales-invoices/book-types");
}

export type SaleInvoiceItemLookupResult =
  | { ok: true; data: FaSrSaleItemLookup }
  | { ok: false; reason: "empty" | "not_found" | "server_error"; message?: string };

export async function lookupSaleInvoiceItem(
  itemCode: string,
  metal: FaSrInvoiceMetal = "diamond",
): Promise<SaleInvoiceItemLookupResult> {
  const code = itemCode.trim();
  if (!code) return { ok: false, reason: "empty" };
  try {
    const res = await api.get<FaSrSaleItemLookup | null>(
      `/fa-sr/sales-invoices/lookup-item/${encodeURIComponent(code)}?metal=${metal}`,
    );
    const row = res.data ?? null;
    if (!row) return { ok: false, reason: "not_found" };
    return { ok: true, data: row };
  } catch (err) {
    const message =
      err instanceof Error && err.message.trim() !== "" ? err.message : undefined;
    return { ok: false, reason: "server_error", message };
  }
}

export function useFaSrSalesInvoiceMutations() {
  const { mutate, loading } = useApiMutation();

  const createInvoice = (input: FaSrSalesInvoiceInput) =>
    mutate<FaSrSalesInvoice>("/fa-sr/sales-invoices", "POST", input, "Invoice created");

  const updateInvoice = (id: string, input: FaSrSalesInvoiceInput) =>
    mutate<FaSrSalesInvoice>(`/fa-sr/sales-invoices/${id}`, "PUT", input, "Invoice updated");

  const deleteInvoice = (id: string) =>
    mutate(`/fa-sr/sales-invoices/${id}`, "DELETE", undefined, "Invoice deleted");

  const bulkDeleteInvoices = (ids: string[]) =>
    mutate(`/fa-sr/sales-invoices/bulk-delete`, "POST", { ids }, "Invoices deleted");

  return { createInvoice, updateInvoice, deleteInvoice, bulkDeleteInvoices, loading };
}

export function useFaSrSalesInvoiceFileIo() {
  return useMasterFileIo("/fa-sr/sales-invoices", "sales-invoices");
}

export interface PurchaseVoucherFilters {
  search?: string;
  branchId?: string;
  metal?: FaSrPurchaseJewelleryType;
  purchaseMode?: string;
  onlineOffline?: string;
  operationGroup?: string;
  dateFrom?: string;
  dateTo?: string;
}

export function useFaSrPurchaseVouchers(filters: PurchaseVoucherFilters = {}) {
  const qs = new URLSearchParams();
  if (filters.metal) qs.set("metal", filters.metal);
  if (filters.search) qs.set("search", filters.search);
  if (filters.branchId) qs.set("branch_id", filters.branchId);
  if (filters.purchaseMode && filters.purchaseMode !== "all")
    qs.set("purchase_mode", filters.purchaseMode);
  if (filters.onlineOffline && filters.onlineOffline !== "all")
    qs.set("online_offline", filters.onlineOffline);
  if (filters.operationGroup && filters.operationGroup !== "all") {
    qs.set("operation_group", filters.operationGroup);
  }
  if (filters.dateFrom) qs.set("date_from", filters.dateFrom);
  if (filters.dateTo) qs.set("date_to", filters.dateTo);
  const query = qs.toString();
  return useApi<FaSrPurchaseVoucher[]>(`/fa-sr/purchase-vouchers${query ? `?${query}` : ""}`);
}

export function useFaSrPurchaseVoucher(id: string | null) {
  return useApi<FaSrPurchaseVoucher>(id ? `/fa-sr/purchase-vouchers/${id}` : null);
}

/** Preview of the next ပြေစာအမှတ် for the drawer's read-only field. */
export function useFaSrPurchaseVoucherNextNo(
  branchId: string | null,
  voucherDate: string | null,
  enabled = true,
) {
  const qs = new URLSearchParams();
  if (branchId) qs.set("branch_id", branchId);
  if (voucherDate) qs.set("voucher_date", voucherDate);
  return useApi<{ voucher_no: string }>(
    enabled && voucherDate ? `/fa-sr/purchase-vouchers/next-no?${qs.toString()}` : null,
  );
}

/** HR employee directory lookup (proxied; X-KPI-Key stays on the backend). */
export async function lookupEmployees(q: string): Promise<FaSrEmployeeLookup[]> {
  const term = q.trim();
  if (!term) return [];
  try {
    const res = await api.get<FaSrEmployeeLookup[]>(
      `/fa-sr/employees/lookup?q=${encodeURIComponent(term)}`,
    );
    return Array.isArray(res.data) ? res.data : [];
  } catch {
    return [];
  }
}

/** Sale invoice auto-fill for Return mode. */
export async function lookupSaleInvoiceForReturn(
  invoiceNo: string,
  metal: string,
): Promise<FaSrPurchaseInvoiceLookup | null> {
  const no = invoiceNo.trim();
  if (!no) return null;
  try {
    const res = await api.get<FaSrPurchaseInvoiceLookup | null>(
      `/fa-sr/purchase-vouchers/lookup-invoice/${encodeURIComponent(no)}?metal=${purchaseJewelleryToInvoiceMetal(metal)}`,
    );
    return res.data ?? null;
  } catch {
    return null;
  }
}

export function useFaSrPurchaseVoucherMutations() {
  const { mutate, loading } = useApiMutation();

  const createVoucher = (input: FaSrPurchaseVoucherInput) =>
    mutate<FaSrPurchaseVoucher>("/fa-sr/purchase-vouchers", "POST", input, "Purchase voucher created");

  const updateVoucher = (id: string, input: FaSrPurchaseVoucherInput) =>
    mutate<FaSrPurchaseVoucher>(`/fa-sr/purchase-vouchers/${id}`, "PUT", input, "Purchase voucher updated");

  const deleteVoucher = (id: string) =>
    mutate(`/fa-sr/purchase-vouchers/${id}`, "DELETE", undefined, "Purchase voucher deleted");

  const bulkDeleteVouchers = (ids: string[]) =>
    mutate(`/fa-sr/purchase-vouchers/bulk-delete`, "POST", { ids }, "Purchase vouchers deleted");

  return { createVoucher, updateVoucher, deleteVoucher, bulkDeleteVouchers, loading };
}

export function useFaSrPurchaseVoucherFileIo() {
  return useMasterFileIo("/fa-sr/purchase-vouchers", "purchase-vouchers");
}

export interface LedgerFilters {
  search?: string;
  branchId?: string;
  transactionType?: string;
  coaId?: string;
  paymentTab?: string;
  dateFrom?: string;
  dateTo?: string;
}

function ledgerQuery(bookType: FaSrLedgerBookType, filters: LedgerFilters): string {
  const qs = new URLSearchParams({ book_type: bookType });
  if (filters.search) qs.set("search", filters.search);
  if (filters.branchId) qs.set("branch_id", filters.branchId);
  if (filters.transactionType && filters.transactionType !== "all")
    qs.set("transaction_type", filters.transactionType);
  if (filters.coaId) qs.set("coa_id", filters.coaId);
  if (filters.paymentTab && filters.paymentTab !== "all")
    qs.set("payment_tab", filters.paymentTab);
  if (filters.dateFrom) qs.set("date_from", filters.dateFrom);
  if (filters.dateTo) qs.set("date_to", filters.dateTo);
  return qs.toString();
}

export function useFaSrLedgerEntries(
  bookType: FaSrLedgerBookType,
  filters: LedgerFilters = {},
) {
  return useApi<FaSrLedgerRegister>(
    `/fa-sr/ledger-entries?${ledgerQuery(bookType, filters)}`,
  );
}

export function useFaSrLedgerMutations() {
  const { mutate, loading } = useApiMutation();

  const createEntry = (input: FaSrLedgerEntryInput) =>
    mutate<FaSrLedgerEntryInput>("/fa-sr/ledger-entries", "POST", input, "Ledger entry created");

  return { createEntry, loading };
}

/** POST /fa-sr/ledger-entries/export with the selected columns → xlsx download. */
export async function exportFaSrLedgerEntries(
  bookType: FaSrLedgerBookType,
  filters: LedgerFilters,
  columns: string[],
): Promise<void> {
  try {
    const token = getAuthToken();
    const res = await fetch(`${getApiUrl()}/fa-sr/ledger-entries/export`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/octet-stream",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({
        book_type: bookType,
        columns,
        ...Object.fromEntries(
          Object.entries(ledgerQuery(bookType, filters)).filter(
            ([k]) => k !== "book_type",
          ),
        ),
      }),
    });
    if (!res.ok) {
      const data = await res.json().catch(() => null);
      throw new Error(data?.message || `Export failed (${res.status})`);
    }
    await saveDownloadedFile(res, "ledger.xlsx");
    toast.success("Export downloaded");
  } catch (e) {
    toast.error(e instanceof Error ? e.message : "Export failed");
  }
}

/* ---------- Opening Balance ---------- */

export interface OpeningBalanceFilters {
  search?: string;
  branchId?: string;
  bookType?: string;
  coaId?: string;
  dateFrom?: string;
  dateTo?: string;
}

export function useFaSrOpeningBalances(filters: OpeningBalanceFilters = {}) {
  const qs = new URLSearchParams();
  if (filters.search) qs.set("search", filters.search);
  if (filters.branchId) qs.set("branch_id", filters.branchId);
  if (filters.bookType && filters.bookType !== "all") qs.set("book_type", filters.bookType);
  if (filters.coaId && filters.coaId !== "all") qs.set("coa_id", filters.coaId);
  if (filters.dateFrom) qs.set("date_from", filters.dateFrom);
  if (filters.dateTo) qs.set("date_to", filters.dateTo);
  const query = qs.toString();
  return useApi<FaSrOpeningBalanceList>(
    `/fa-sr/opening-balances${query ? `?${query}` : ""}`,
  );
}

export function useFaSrOpeningBalanceMutations() {
  const { mutate, loading } = useApiMutation();

  const createEntry = (input: FaSrOpeningBalanceInput) =>
    mutate<FaSrOpeningBalance>("/fa-sr/opening-balances", "POST", input, "Opening balance saved");

  const updateEntry = (id: string, input: FaSrOpeningBalanceInput) =>
    mutate<FaSrOpeningBalance>(`/fa-sr/opening-balances/${id}`, "PUT", input, "Opening balance updated");

  const deleteEntry = (id: string) =>
    mutate(`/fa-sr/opening-balances/${id}`, "DELETE", undefined, "Opening balance deleted");

  return { createEntry, updateEntry, deleteEntry, loading };
}

export function useFaSrOpeningBalanceImportExport() {
  const { downloadTemplate, exportFile, importFile, busy } = useMasterFileIo(
    "/fa-sr/opening-balances",
    "opening-balances",
  );

  const exportRows = (filters: OpeningBalanceFilters = {}) => {
    const extra: Record<string, string> = {};
    if (filters.search) extra.search = filters.search;
    if (filters.branchId) extra.branch_id = filters.branchId;
    if (filters.bookType && filters.bookType !== "all") extra.book_type = filters.bookType;
    if (filters.coaId && filters.coaId !== "all") extra.coa_id = filters.coaId;
    if (filters.dateFrom) extra.date_from = filters.dateFrom;
    if (filters.dateTo) extra.date_to = filters.dateTo;
    return exportFile("xlsx", extra);
  };

  return {
    downloadTemplate,
    exportRows,
    importRows: (file: File) => importFile(file),
    busy,
  };
}

export function useFaSrOpeningStock(filters: {
  metal: string;
  search?: string;
  branchId?: string;
}) {
  const qs = new URLSearchParams();
  qs.set("metal", filters.metal);
  if (filters.search) qs.set("search", filters.search);
  if (filters.branchId) qs.set("branch_id", filters.branchId);
  return useApi<FaSrOpeningStockList>(`/fa-sr/opening-balances/stock?${qs.toString()}`);
}

export function useFaSrOpeningStockMutations() {
  const { mutate, loading } = useApiMutation();
  const createRow = (input: FaSrOpeningStockInput) =>
    mutate<FaSrOpeningStockRow>("/fa-sr/opening-balances/stock", "POST", input, "Stock opening saved");
  const updateRow = (id: string, input: FaSrOpeningStockInput) =>
    mutate<FaSrOpeningStockRow>(`/fa-sr/opening-balances/stock/${id}`, "PUT", input, "Stock opening updated");
  const deleteRow = (id: string, metal: string, branchId?: string) => {
    const qs = new URLSearchParams({ metal });
    if (branchId) qs.set("branch_id", branchId);
    return mutate(`/fa-sr/opening-balances/stock/${id}?${qs.toString()}`, "DELETE", undefined, "Stock opening removed");
  };
  return { createRow, updateRow, deleteRow, loading };
}

export function useFaSrOpeningAdvances(filters: { search?: string; branchId?: string } = {}) {
  const qs = new URLSearchParams();
  if (filters.search) qs.set("search", filters.search);
  if (filters.branchId) qs.set("branch_id", filters.branchId);
  const query = qs.toString();
  return useApi<FaSrOpeningAdvanceList>(
    `/fa-sr/opening-balances/advance-payments${query ? `?${query}` : ""}`,
  );
}

export function useFaSrOpeningAdvanceMutations() {
  const { mutate, loading } = useApiMutation();
  const createRow = (input: FaSrOpeningAdvanceInput) =>
    mutate<FaSrOpeningAdvance>("/fa-sr/opening-balances/advance-payments", "POST", input, "Opening advance saved");
  const updateRow = (id: string, input: FaSrOpeningAdvanceInput) =>
    mutate<FaSrOpeningAdvance>(`/fa-sr/opening-balances/advance-payments/${id}`, "PUT", input, "Opening advance updated");
  const deleteRow = (id: string) =>
    mutate(`/fa-sr/opening-balances/advance-payments/${id}`, "DELETE", undefined, "Opening advance deleted");
  return { createRow, updateRow, deleteRow, loading };
}

export function useFaSrOpeningSaleAdvances(filters: { search?: string; branchId?: string } = {}) {
  const qs = new URLSearchParams();
  if (filters.search) qs.set("search", filters.search);
  if (filters.branchId) qs.set("branch_id", filters.branchId);
  const query = qs.toString();
  return useApi<FaSrOpeningSaleAdvanceList>(
    `/fa-sr/opening-balances/sale-advances${query ? `?${query}` : ""}`,
  );
}

export function useFaSrOpeningSaleAdvanceMutations() {
  const { mutate, loading } = useApiMutation();
  const createRow = (input: FaSrOpeningSaleAdvanceInput) =>
    mutate<FaSrOpeningSaleAdvance>("/fa-sr/opening-balances/sale-advances", "POST", input, "Opening sale advance saved");
  const updateRow = (id: string, input: FaSrOpeningSaleAdvanceInput) =>
    mutate<FaSrOpeningSaleAdvance>(`/fa-sr/opening-balances/sale-advances/${id}`, "PUT", input, "Opening sale advance updated");
  const deleteRow = (id: string) =>
    mutate(`/fa-sr/opening-balances/sale-advances/${id}`, "DELETE", undefined, "Opening sale advance deleted");
  return { createRow, updateRow, deleteRow, loading };
}

/* ---------- Sale Advance Voucher ---------- */

export interface SaleAdvanceFilters {
  search?: string;
  branchId?: string;
  coaId?: string;
  jewelleryType?: string;
  status?: string;
  dateFrom?: string;
  dateTo?: string;
}

export function useFaSrSaleAdvanceVouchers(filters: SaleAdvanceFilters = {}) {
  const qs = new URLSearchParams();
  if (filters.search) qs.set("search", filters.search);
  if (filters.branchId) qs.set("branch_id", filters.branchId);
  if (filters.coaId && filters.coaId !== "all") qs.set("coa_id", filters.coaId);
  if (filters.jewelleryType && filters.jewelleryType !== "all") qs.set("jewellery_type", filters.jewelleryType);
  if (filters.status && filters.status !== "all") qs.set("status", filters.status);
  if (filters.dateFrom) qs.set("date_from", filters.dateFrom);
  if (filters.dateTo) qs.set("date_to", filters.dateTo);
  const query = qs.toString();
  return useApi<FaSrSaleAdvanceVoucher[]>(
    `/fa-sr/sale-advance-vouchers${query ? `?${query}` : ""}`,
  );
}

export function useFaSrSaleAdvanceVoucher(id: string | null) {
  return useApi<FaSrSaleAdvanceVoucher>(
    id ? `/fa-sr/sale-advance-vouchers/${id}` : null,
  );
}

/** All open advances (balance > 0) for the invoice drawer's picker. */
export function useFaSrOpenSaleAdvances(
  enabled = true,
  params: { branchId?: string | null } = {},
) {
  const qs = new URLSearchParams();
  if (params.branchId) qs.set("branch_id", params.branchId);
  const query = qs.toString();
  return useApi<FaSrOpenSaleAdvance[]>(
    enabled
      ? `/fa-sr/sale-advance-vouchers/open${query ? `?${query}` : ""}`
      : null,
  );
}

/** Preview of the next Payment Vr for the Refund drawer field. */
export function useFaSrSaleAdvanceRefundVr(
  branchId: string | null,
  refundDate: string | null,
  enabled = true,
) {
  const qs = new URLSearchParams();
  if (branchId) qs.set("branch_id", branchId);
  if (refundDate) qs.set("refund_date", refundDate);
  return useApi<{ payment_vr: string }>(
    enabled && refundDate
      ? `/fa-sr/sale-advance-vouchers/refund-vr-preview?${qs.toString()}`
      : null,
  );
}

export function useFaSrSaleAdvanceMutations() {
  const { mutate, loading } = useApiMutation();

  const createVoucher = (input: FaSrSaleAdvanceInput) =>
    mutate<FaSrSaleAdvanceVoucher>(
      "/fa-sr/sale-advance-vouchers",
      "POST",
      input,
      "Advance voucher created",
    );

  const updateVoucher = (id: string, input: FaSrSaleAdvanceInput) =>
    mutate<FaSrSaleAdvanceVoucher>(
      `/fa-sr/sale-advance-vouchers/${id}`,
      "PUT",
      input,
      "Advance voucher updated",
    );

  const deleteVoucher = (id: string) =>
    mutate(
      `/fa-sr/sale-advance-vouchers/${id}`,
      "DELETE",
      undefined,
      "Advance voucher voided",
    );

  const refundVoucher = (id: string, input: FaSrSaleAdvanceRefundInput) =>
    mutate<FaSrSaleAdvanceVoucher>(
      `/fa-sr/sale-advance-vouchers/${id}/refund`,
      "POST",
      input,
      "Refund posted",
    );

  const deleteRefundVoucher = (id: string, vr: string | null) =>
    mutate<FaSrSaleAdvanceVoucher>(
      `/fa-sr/sale-advance-vouchers/${id}/refund-vouchers/${encodeURIComponent(vr ?? "_")}`,
      "DELETE",
      undefined,
      "Refund voucher removed",
    );

  return { createVoucher, updateVoucher, deleteVoucher, refundVoucher, deleteRefundVoucher, loading };
}

/* ---------------- Account Receivable ---------------- */

export interface AccountReceivableFilters {
  search?: string;
  bookTarget?: string;
  branchId?: string;
  inventoryType?: string;
  status?: string;
  dateFrom?: string;
  dateTo?: string;
}

export function useFaSrAccountReceivables(filters: AccountReceivableFilters = {}) {
  const qs = new URLSearchParams();
  if (filters.search) qs.set("search", filters.search);
  if (filters.bookTarget && filters.bookTarget !== "all") qs.set("book_target", filters.bookTarget);
  if (filters.branchId) qs.set("branch_id", filters.branchId);
  if (filters.inventoryType && filters.inventoryType !== "all") qs.set("inventory_type", filters.inventoryType);
  if (filters.status && filters.status !== "all") qs.set("status", filters.status);
  if (filters.dateFrom) qs.set("date_from", filters.dateFrom);
  if (filters.dateTo) qs.set("date_to", filters.dateTo);
  const query = qs.toString();
  return useApi<FaSrAccountReceivable[]>(
    `/fa-sr/account-receivables${query ? `?${query}` : ""}`,
  );
}

export function useFaSrAccountReceivable(id: string | null) {
  return useApi<FaSrAccountReceivable>(
    id ? `/fa-sr/account-receivables/${id}` : null,
  );
}

export function useFaSrAccountReceivableMutations() {
  const { mutate, loading } = useApiMutation();

  const createReceivable = (input: FaSrAccountReceivableInput) =>
    mutate<FaSrAccountReceivable>(
      "/fa-sr/account-receivables",
      "POST",
      input,
      "Receivable created",
    );

  const updateReceivable = (id: string, input: Partial<FaSrAccountReceivableInput>) =>
    mutate<FaSrAccountReceivable>(
      `/fa-sr/account-receivables/${id}`,
      "PUT",
      input,
      "Receivable updated",
    );

  const deleteReceivable = (id: string) =>
    mutate(
      `/fa-sr/account-receivables/${id}`,
      "DELETE",
      undefined,
      "Receivable deleted",
    );

  const receivePayment = (id: string, input: FaSrArReceiptInput) =>
    mutate<FaSrAccountReceivable>(
      `/fa-sr/account-receivables/${id}/receipts`,
      "POST",
      input,
      "Payment received",
    );

  const deleteReceipt = (id: string, receiptId: string) =>
    mutate<FaSrAccountReceivable>(
      `/fa-sr/account-receivables/${id}/receipts/${receiptId}`,
      "DELETE",
      undefined,
      "Receipt removed",
    );

  const deleteReceiptVoucher = (id: string, vr: string | null) =>
    mutate<FaSrAccountReceivable>(
      `/fa-sr/account-receivables/${id}/receipt-vouchers/${encodeURIComponent(vr ?? "_")}`,
      "DELETE",
      undefined,
      "Receipt voucher removed",
    );

  const bulkDelete = (ids: string[]) =>
    mutate<{ deleted: number }>(
      "/fa-sr/account-receivables/bulk-delete",
      "POST",
      { ids },
      "Receivables deleted",
    );

  return {
    createReceivable,
    updateReceivable,
    deleteReceivable,
    receivePayment,
    deleteReceipt,
    deleteReceiptVoucher,
    bulkDelete,
    loading,
  };
}

/** Template download + filtered export + import for the AR workbench header. */
export function useFaSrAccountReceivableFileIo() {
  const io = useMasterFileIo("account-receivables", "account-receivable");
  return io;
}

/** Template download + import + filtered export for the Sale Advance workbench header. */
export function useFaSrSaleAdvanceFileIo() {
  return useMasterFileIo("sale-advance-vouchers", "sale-advance-vouchers");
}

// --------------------------------------------------------- Receipt/Payment Vouchers

export interface VoucherFilters {
  search?: string;
  bookTarget?: string;
  branchId?: string;
  paidType?: string;
  dateFrom?: string;
  dateTo?: string;
}

export function useFaSrVouchers(kind: FaSrVoucherKind, filters: VoucherFilters = {}) {
  const qs = new URLSearchParams();
  if (filters.search) qs.set("search", filters.search);
  if (filters.bookTarget && filters.bookTarget !== "all") qs.set("book_target", filters.bookTarget);
  if (filters.branchId) qs.set("branch_id", filters.branchId);
  if (filters.paidType && filters.paidType !== "all") qs.set("paid_type", filters.paidType);
  if (filters.dateFrom) qs.set("date_from", filters.dateFrom);
  if (filters.dateTo) qs.set("date_to", filters.dateTo);
  const query = qs.toString();
  return useApi<FaSrVoucher[]>(
    `/fa-sr/${kind}-vouchers${query ? `?${query}` : ""}`,
  );
}

export function useFaSrVoucher(kind: FaSrVoucherKind, id: string | null) {
  return useApi<FaSrVoucher>(
    id ? `/fa-sr/${kind}-vouchers/${id}` : null,
  );
}

export function useFaSrVoucherMutations(kind: FaSrVoucherKind) {
  const { mutate, loading } = useApiMutation();
  const base = `/fa-sr/${kind}-vouchers`;
  const label = kind === "payment" ? "Payment voucher" : "Receipt voucher";

  const createVoucher = (input: FaSrVoucherInput) =>
    mutate<FaSrVoucher>(base, "POST", input, `${label} created`);

  const updateVoucher = (id: string, input: Partial<FaSrVoucherInput>) =>
    mutate<FaSrVoucher>(`${base}/${id}`, "PUT", input, `${label} updated`);

  const deleteVoucher = (id: string) =>
    mutate(`${base}/${id}`, "DELETE", undefined, `${label} deleted`);

  const bulkDelete = (ids: string[]) =>
    mutate<{ deleted: number }>(
      `${base}/bulk-delete`,
      "POST",
      { ids },
      `${label}s deleted`,
    );

  return { createVoucher, updateVoucher, deleteVoucher, bulkDelete, loading };
}

/** Template download + filtered export + import for the voucher workbenches. */
export function useFaSrVoucherFileIo(kind: FaSrVoucherKind) {
  return useMasterFileIo(`${kind}-vouchers`, `${kind}-vouchers`);
}

// ------------------------------------------------------------- Journal

export interface JournalFilters {
  search?: string;
  branchId?: string;
  dateFrom?: string;
  dateTo?: string;
}

export function useFaSrJournals(filters: JournalFilters = {}) {
  const qs = new URLSearchParams();
  if (filters.search) qs.set("search", filters.search);
  if (filters.branchId) qs.set("branch_id", filters.branchId);
  if (filters.dateFrom) qs.set("date_from", filters.dateFrom);
  if (filters.dateTo) qs.set("date_to", filters.dateTo);
  const query = qs.toString();
  return useApi<FaSrJournalListRow[]>(
    `/fa-sr/journals${query ? `?${query}` : ""}`,
  );
}

export function useFaSrJournal(id: string | null) {
  return useApi<FaSrJournal>(id ? `/fa-sr/journals/${id}` : null);
}

/** JR No preview — JR-S{n} MMYY NNN for the drawer's field. */
export async function fetchFaSrJrNoPreview(params: {
  branchId?: string | null;
  journalDate?: string;
}) {
  const qs = new URLSearchParams();
  if (params.branchId) qs.set("branch_id", params.branchId);
  if (params.journalDate) qs.set("journal_date", params.journalDate);
  const res = await api.get<{ jr_no: string }>(`/fa-sr/journals/jr-no-preview?${qs}`);
  return res.data?.jr_no ?? "";
}

export function useFaSrJournalMutations() {
  const { mutate, loading } = useApiMutation();

  const createJournal = (input: FaSrJournalInput) =>
    mutate<FaSrJournal>("/fa-sr/journals", "POST", input, "Journal created");

  const updateJournal = (id: string, input: FaSrJournalInput) =>
    mutate<FaSrJournal>(`/fa-sr/journals/${id}`, "PUT", input, "Journal updated");

  const deleteJournal = (id: string) =>
    mutate(`/fa-sr/journals/${id}`, "DELETE", undefined, "Journal deleted");

  const bulkDelete = (ids: string[]) =>
    mutate<{ deleted: number }>(
      "/fa-sr/journals/bulk-delete",
      "POST",
      { ids },
      "Journals deleted",
    );

  return { createJournal, updateJournal, deleteJournal, bulkDelete, loading };
}

/** Template download + import + filtered export for the Journal workbench header. */
export function useFaSrJournalFileIo() {
  return useMasterFileIo("journals", "journal");
}

// ------------------------------------------------------------- Advance Payment

export interface AdvancePaymentFilters {
  search?: string;
  bookTarget?: string;
  branchId?: string;
  status?: string;
  dateFrom?: string;
  dateTo?: string;
}

export function useFaSrAdvancePayments(
  filters: AdvancePaymentFilters = {},
  enabled = true,
) {
  const qs = new URLSearchParams();
  if (filters.search) qs.set("search", filters.search);
  if (filters.bookTarget && filters.bookTarget !== "all") qs.set("book_target", filters.bookTarget);
  if (filters.branchId) qs.set("branch_id", filters.branchId);
  if (filters.status && filters.status !== "all") qs.set("status", filters.status);
  if (filters.dateFrom) qs.set("date_from", filters.dateFrom);
  if (filters.dateTo) qs.set("date_to", filters.dateTo);
  const query = qs.toString();
  return useApi<FaSrAdvancePayment[]>(
    enabled ? `/fa-sr/advance-payments${query ? `?${query}` : ""}` : null,
  );
}

export function useFaSrAdvancePayment(id: string | null) {
  return useApi<FaSrAdvancePayment>(
    id ? `/fa-sr/advance-payments/${id}` : null,
  );
}

/** Advance Payment Vr preview — PV-ADVC/ADVD-EXP S{n} DDMMYYYYNNN. */
export async function fetchFaSrPaymentVrPreview(params: {
  bookTarget: FaSrLedgerBookType;
  branchId?: string | null;
  advanceDate?: string;
}) {
  const qs = new URLSearchParams({ book_target: params.bookTarget });
  if (params.branchId) qs.set("branch_id", params.branchId);
  if (params.advanceDate) qs.set("advance_date", params.advanceDate);
  const res = await api.get<{ advance_vr: string }>(
    `/fa-sr/advance-payments/payment-vr-preview?${qs}`,
  );
  return res.data?.advance_vr ?? "";
}

/** Advance Receipt Vr preview — PV-ADVC/ADVD-REC S{n} DDMMYYYYNNN. */
export async function fetchFaSrReceiptVrPreview(
  advanceId: string,
  receiptDate?: string,
) {
  const qs = new URLSearchParams();
  if (receiptDate) qs.set("receipt_date", receiptDate);
  const res = await api.get<{ receipt_vr: string }>(
    `/fa-sr/advance-payments/${advanceId}/receipt-vr-preview${qs.size ? `?${qs}` : ""}`,
  );
  return res.data?.receipt_vr ?? "";
}

export function useFaSrAdvancePaymentMutations() {
  const { mutate, loading } = useApiMutation();

  const createAdvance = (input: FaSrAdvancePaymentInput) =>
    mutate<FaSrAdvancePayment>(
      "/fa-sr/advance-payments",
      "POST",
      input,
      "Advance Payment created",
    );

  const updateAdvance = (id: string, input: FaSrAdvancePaymentInput) =>
    mutate<FaSrAdvancePayment>(
      `/fa-sr/advance-payments/${id}`,
      "PUT",
      input,
      "Advance Payment updated",
    );

  const deleteAdvance = (id: string) =>
    mutate(
      `/fa-sr/advance-payments/${id}`,
      "DELETE",
      undefined,
      "Advance Payment deleted",
    );

  /** Settle / claim / return — one Advance Receipt Vr (PV-…-REC). */
  const settleAdvance = (id: string, input: FaSrAdvanceReceiptInput) =>
    mutate<{ receipt_vr: string; advance: FaSrAdvancePayment }>(
      `/fa-sr/advance-payments/${id}/receipt-vouchers`,
      "POST",
      input,
      "Advance Receipt Voucher posted",
    );

  const deleteReceiptVoucher = (id: string, voucherId: string) =>
    mutate<FaSrAdvancePayment>(
      `/fa-sr/advance-payments/${id}/receipt-vouchers/${voucherId}`,
      "DELETE",
      undefined,
      "Advance Receipt Voucher removed",
    );

  const bulkDelete = (ids: string[]) =>
    mutate<{ deleted: number }>(
      "/fa-sr/advance-payments/bulk-delete",
      "POST",
      { ids },
      "Advances deleted",
    );

  return {
    createAdvance,
    updateAdvance,
    deleteAdvance,
    settleAdvance,
    deleteReceiptVoucher,
    bulkDelete,
    loading,
  };
}

/** Template download + import + filtered export for the Advance Payment workbench header. */
export function useFaSrAdvancePaymentFileIo() {
  return useMasterFileIo("advance-payments", "advance-payment");
}

/** Flat Advance Receipt Vr list for the stacked "Advance Receipt" section. */
export interface AdvanceReceiptFilters {
  search?: string;
  bookTarget?: string;
  branchId?: string;
  paidType?: string;
  dateFrom?: string;
  dateTo?: string;
}

export function useFaSrAdvanceReceiptVouchers(filters: AdvanceReceiptFilters = {}) {
  const qs = new URLSearchParams();
  if (filters.search) qs.set("search", filters.search);
  if (filters.bookTarget && filters.bookTarget !== "all") qs.set("book_target", filters.bookTarget);
  if (filters.branchId) qs.set("branch_id", filters.branchId);
  if (filters.paidType && filters.paidType !== "all") qs.set("paid_type", filters.paidType);
  if (filters.dateFrom) qs.set("date_from", filters.dateFrom);
  if (filters.dateTo) qs.set("date_to", filters.dateTo);
  const query = qs.toString();
  return useApi<FaSrAdvanceReceiptRow[]>(
    `/fa-sr/advance-payments/receipt-vouchers${query ? `?${query}` : ""}`,
  );
}

/** Diamond / Platinum stock reports — Report-1/2/3 (branch + from/to date range). */
export interface FaSrReportFilters {
  branchId?: string;
  fromDate?: string;
  toDate?: string;
  /** @deprecated Prefer fromDate/toDate; kept as toDate fallback. */
  date?: string;
  gramPrice?: number | string;
  operationGroup?: string;
  enabled?: boolean;
}

function appendReportDateParams(qs: URLSearchParams, filters: FaSrReportFilters) {
  const from = filters.fromDate || filters.date;
  const to = filters.toDate || filters.date || from;
  if (from) qs.set("from_date", from);
  if (to) qs.set("to_date", to);
  // Legacy single-date param for older clients / export tooling.
  if (to) qs.set("date", to);
}

export function useFaSrDiamondReport(report: 1 | 2 | 3, filters: FaSrReportFilters = {}) {
  const qs = new URLSearchParams();
  if (filters.branchId) qs.set("branch_id", filters.branchId);
  appendReportDateParams(qs, filters);
  const query = qs.toString();
  const enabled = filters.enabled !== false;
  return useApi<FaSrDiamondReportPayload>(
    enabled ? `/fa-sr/reports/diamond/${report}${query ? `?${query}` : ""}` : null,
  );
}

export function useFaSrPlatinumReport(report: 1 | 2 | 3, filters: FaSrReportFilters = {}) {
  const qs = new URLSearchParams();
  if (filters.branchId) qs.set("branch_id", filters.branchId);
  appendReportDateParams(qs, filters);
  if (filters.gramPrice !== undefined && filters.gramPrice !== "" && filters.gramPrice !== null) {
    qs.set("gram_price", String(filters.gramPrice));
  }
  const query = qs.toString();
  const enabled = filters.enabled !== false;
  return useApi<FaSrPlatinumReportPayload>(
    enabled ? `/fa-sr/reports/platinum/${report}${query ? `?${query}` : ""}` : null,
  );
}

export function useFaSrGoldAcInventories(
  params: {
    search?: string;
    branch?: string;
    branchId?: string;
    stockView?: "all" | "in_stock" | "sold_out" | "transferred" | "transferred_out" | "deleted";
  } = {},
) {
  const qs = new URLSearchParams();
  if (params.search) qs.set("search", params.search);
  if (params.branch) qs.set("branch", params.branch);
  if (params.branchId) qs.set("branch_id", params.branchId);
  if (params.stockView && params.stockView !== "in_stock") {
    qs.set("stock_view", params.stockView);
  }
  const query = qs.toString();

  return useApi<FaSrGoldAcInventory[]>(
    `/fa-sr/gold-ac-inventories${query ? `?${query}` : ""}`,
  );
}

export function useFaSrGoldAcInventoryMutations() {
  const { mutate, loading } = useApiMutation();

  const createInventory = (input: Partial<FaSrGoldAcInventoryInput>) =>
    mutate<FaSrGoldAcInventory>("/fa-sr/gold-ac-inventories", "POST", input, "");

  const transferInventory = (id: string, input: FaSrInventoryTransferInput) =>
    mutate<{ source: FaSrGoldAcInventory; target: FaSrGoldAcInventory; transfer_group: string }>(
      `/fa-sr/gold-ac-inventories/${id}/transfer`,
      "POST",
      input,
      "Item transferred",
    );

  const sellInventory = (id: string, input: FaSrInventorySaleInput) =>
    mutate<FaSrGoldAcInventory>(
      `/fa-sr/gold-ac-inventories/${id}/sell`,
      "POST",
      input,
      "Item marked as sold/out",
    );

  const updateInventory = (id: string, input: Partial<FaSrGoldAcInventoryInput>) =>
    mutate<FaSrGoldAcInventory>(`/fa-sr/gold-ac-inventories/${id}`, "PUT", input, "");

  const deleteInventory = (id: string) =>
    mutate<void>(`/fa-sr/gold-ac-inventories/${id}`, "DELETE", undefined, "Row deleted");

  const restoreInventory = (id: string) =>
    mutate<FaSrGoldAcInventory>(`/fa-sr/gold-ac-inventories/${id}/restore`, "POST", undefined, "Row restored");

  return { createInventory, transferInventory, sellInventory, updateInventory, deleteInventory, restoreInventory, loading };
}

export function useFaSrGoldAcInventoryImportExport() {
  const { downloadTemplate, exportFile, importFile, preflightImport, busy } = useMasterFileIo(
    "/fa-sr/gold-ac-inventories",
    "gold-ac-inventory",
  );

  return {
    downloadTemplate,
    exportInventories: exportFile,
    importInventories: importFile,
    preflightImport,
    busy,
  };
}

export function useFaSrGoldAcStockTransfers(
  params: {
    search?: string;
    branch?: string;
    from_branch?: string;
    to_branch?: string;
    direction?: "all" | "out" | "in";
    from_date?: string;
    to_date?: string;
  } = {},
) {
  const qs = new URLSearchParams();
  if (params.search) qs.set("search", params.search);
  if (params.branch) qs.set("branch", params.branch);
  if (params.from_branch) qs.set("from_branch", params.from_branch);
  if (params.to_branch) qs.set("to_branch", params.to_branch);
  if (params.direction && params.direction !== "all") qs.set("direction", params.direction);
  if (params.from_date) qs.set("from_date", params.from_date);
  if (params.to_date) qs.set("to_date", params.to_date);
  const query = qs.toString();

  return useApi<FaSrGoldAcStockTransfer[]>(
    `/fa-sr/gold-ac-stock-transfers${query ? `?${query}` : ""}`,
  );
}

export function useFaSrGoldAcReport(filters: FaSrReportFilters = {}) {
  const qs = new URLSearchParams();
  if (filters.branchId) qs.set("branch_id", filters.branchId);
  appendReportDateParams(qs, filters);
  const query = qs.toString();
  const enabled = filters.enabled !== false;
  return useApi<FaSrGoldAcReportPayload>(
    enabled ? `/fa-sr/reports/gold-ac${query ? `?${query}` : ""}` : null,
  );
}

export function useFaSrGoldNkInventories(
  params: {
    search?: string;
    branch?: string;
    branchId?: string;
    stockView?: "all" | "in_stock" | "sold_out" | "transferred" | "transferred_out" | "deleted";
  } = {},
) {
  const qs = new URLSearchParams();
  if (params.search) qs.set("search", params.search);
  if (params.branch) qs.set("branch", params.branch);
  if (params.branchId) qs.set("branch_id", params.branchId);
  if (params.stockView && params.stockView !== "in_stock") {
    qs.set("stock_view", params.stockView);
  }
  const query = qs.toString();

  return useApi<FaSrGoldNkInventory[]>(
    `/fa-sr/gold-nk-inventories${query ? `?${query}` : ""}`,
  );
}

export function useFaSrGoldNkInventoryMutations() {
  const { mutate, loading } = useApiMutation();

  const createInventory = (input: Partial<FaSrGoldNkInventoryInput>) =>
    mutate<FaSrGoldNkInventory>("/fa-sr/gold-nk-inventories", "POST", input, "");

  const transferInventory = (id: string, input: FaSrInventoryTransferInput) =>
    mutate<{ source: FaSrGoldNkInventory; target: FaSrGoldNkInventory; transfer_group: string }>(
      `/fa-sr/gold-nk-inventories/${id}/transfer`,
      "POST",
      input,
      "Item transferred",
    );

  const sellInventory = (id: string, input: FaSrInventorySaleInput) =>
    mutate<FaSrGoldNkInventory>(
      `/fa-sr/gold-nk-inventories/${id}/sell`,
      "POST",
      input,
      "Item marked as sold/out",
    );

  const updateInventory = (id: string, input: Partial<FaSrGoldNkInventoryInput>) =>
    mutate<FaSrGoldNkInventory>(`/fa-sr/gold-nk-inventories/${id}`, "PUT", input, "");

  const deleteInventory = (id: string) =>
    mutate<void>(`/fa-sr/gold-nk-inventories/${id}`, "DELETE", undefined, "Row deleted");

  const restoreInventory = (id: string) =>
    mutate<FaSrGoldNkInventory>(`/fa-sr/gold-nk-inventories/${id}/restore`, "POST", undefined, "Row restored");

  return { createInventory, transferInventory, sellInventory, updateInventory, deleteInventory, restoreInventory, loading };
}

export function useFaSrGoldNkInventoryImportExport() {
  const { downloadTemplate, exportFile, importFile, preflightImport, busy } = useMasterFileIo(
    "/fa-sr/gold-nk-inventories",
    "gold-nk-inventory",
  );

  return {
    downloadTemplate,
    exportInventories: exportFile,
    importInventories: importFile,
    preflightImport,
    busy,
  };
}

export function useFaSrGoldNkStockTransfers(
  params: {
    search?: string;
    branch?: string;
    from_branch?: string;
    to_branch?: string;
    direction?: "all" | "out" | "in";
    from_date?: string;
    to_date?: string;
  } = {},
) {
  const qs = new URLSearchParams();
  if (params.search) qs.set("search", params.search);
  if (params.branch) qs.set("branch", params.branch);
  if (params.from_branch) qs.set("from_branch", params.from_branch);
  if (params.to_branch) qs.set("to_branch", params.to_branch);
  if (params.direction && params.direction !== "all") qs.set("direction", params.direction);
  if (params.from_date) qs.set("from_date", params.from_date);
  if (params.to_date) qs.set("to_date", params.to_date);
  const query = qs.toString();

  return useApi<FaSrGoldNkStockTransfer[]>(
    `/fa-sr/gold-nk-stock-transfers${query ? `?${query}` : ""}`,
  );
}

export function useFaSrGoldNkReport(filters: FaSrReportFilters = {}) {
  const qs = new URLSearchParams();
  if (filters.branchId) qs.set("branch_id", filters.branchId);
  appendReportDateParams(qs, filters);
  const query = qs.toString();
  const enabled = filters.enabled !== false;
  return useApi<FaSrGoldNkReportPayload>(
    enabled ? `/fa-sr/reports/gold-nk${query ? `?${query}` : ""}` : null,
  );
}

export function useFaSrGoldNkRangeReport(filters: FaSrReportFilters = {}) {
  const qs = new URLSearchParams();
  if (filters.branchId) qs.set("branch_id", filters.branchId);
  appendReportDateParams(qs, filters);
  const query = qs.toString();
  const enabled = filters.enabled !== false;
  return useApi<FaSrGoldNkRangeReportPayload>(
    enabled ? `/fa-sr/reports/gold-nk/1${query ? `?${query}` : ""}` : null,
  );
}

export function useFaSrGoldReport(report: 1 | 2 | 3, filters: FaSrReportFilters = {}) {
  const qs = new URLSearchParams();
  if (filters.branchId) qs.set("branch_id", filters.branchId);
  appendReportDateParams(qs, filters);
  const query = qs.toString();
  const enabled = filters.enabled !== false;
  return useApi<FaSrGoldReportPayload>(
    enabled ? `/fa-sr/reports/gold/${report}${query ? `?${query}` : ""}` : null,
  );
}

/** Sales Performance (BOD) — sale, all-net, ns-density, key-account. */
export function useFaSrSalesPerformance(
  metal: string,
  report: string,
  filters: FaSrReportFilters = {},
) {
  const qs = new URLSearchParams();
  if (filters.branchId) qs.set("branch_id", filters.branchId);
  if (filters.operationGroup && filters.operationGroup !== "all") {
    qs.set("operation_group", filters.operationGroup);
  }
  appendReportDateParams(qs, filters);
  const query = qs.toString();
  const enabled = filters.enabled !== false;
  return useApi<FaSrSalesPerformancePayload>(
    enabled ? `/fa-sr/sales-performance/${metal}/${report}${query ? `?${query}` : ""}` : null,
  );
}

/** F&A (SR) User Management — isolated from global Auth /users */
export interface FaSrUserFilters {
  search?: string;
  role?: string;
  branchId?: string;
  status?: string;
}

export function useFaSrUsers(filters: FaSrUserFilters = {}) {
  const qs = new URLSearchParams();
  if (filters.search) qs.set("search", filters.search);
  if (filters.role && filters.role !== "all") qs.set("role", filters.role);
  if (filters.branchId && filters.branchId !== "all") qs.set("branch_id", filters.branchId);
  if (filters.status && filters.status !== "all") qs.set("status", filters.status);
  const query = qs.toString();
  return useApi<FaSrUser[]>(`/fa-sr/users${query ? `?${query}` : ""}`);
}

export function useFaSrUser(id: string | null | undefined) {
  return useApi<FaSrUser>(id ? `/fa-sr/users/${id}` : null);
}

export function useFaSrUserMutations() {
  const { mutate, loading } = useApiMutation();

  const createUser = (input: FaSrUserInput) =>
    mutate("/fa-sr/users", "POST", input, "User created");

  const updateUser = (id: string, input: FaSrUserInput) =>
    mutate(`/fa-sr/users/${id}`, "PUT", input, "User updated");

  const deleteUser = (id: string) =>
    mutate(`/fa-sr/users/${id}`, "DELETE", undefined, "User deleted");

  return { createUser, updateUser, deleteUser, loading };
}

export function useFaSrRepairs(params: {
  jewellery_type?: string;
  status?: string;
  branch_id?: string;
  search?: string;
} = {}) {
  const qs = new URLSearchParams();
  if (params.jewellery_type) qs.set("jewellery_type", params.jewellery_type);
  if (params.status) qs.set("status", params.status);
  if (params.branch_id) qs.set("branch_id", params.branch_id);
  if (params.search) qs.set("search", params.search);
  const query = qs.toString();
  return useApi<FaSrRepair[]>(`/fa-sr/repairs${query ? `?${query}` : ""}`);
}

export function useFaSrRepairMutations() {
  const { mutate, loading } = useApiMutation();

  const createRepair = (input: FaSrRepairInput) =>
    mutate<FaSrRepair>("/fa-sr/repairs", "POST", input, "Repair registered");

  const updateRepair = (id: string, input: FaSrRepairInput) =>
    mutate<FaSrRepair>(`/fa-sr/repairs/${id}`, "PUT", input, "Repair updated");

  const finishRepair = (id: string, finished_date: string, finished_payload: FaSrRepairFinishedPayload) =>
    mutate<FaSrRepair>(`/fa-sr/repairs/${id}/finish`, "POST", { finished_date, finished_payload }, "Repair finished");

  const deleteRepair = (id: string) =>
    mutate<void>(`/fa-sr/repairs/${id}`, "DELETE", undefined, "Repair deleted");

  return { createRepair, updateRepair, finishRepair, deleteRepair, loading };
}

export function useFaSrRepairItemCodes(jewelleryType: string, branchId: string, enabled: boolean) {
  const qs = new URLSearchParams({ jewellery_type: jewelleryType });
  if (branchId) qs.set("branch_id", branchId);
  return useApi<FaSrRepairItemCode[]>(
    enabled && branchId ? `/fa-sr/repairs/item-codes?${qs.toString()}` : null,
  );
}

export async function lookupFaSrRepairItem(
  jewelleryType: string,
  itemCode: string,
  branchId?: string,
): Promise<{ item: FaSrRepairLookup | null; message: string | null }> {
  const code = itemCode.trim();
  if (!code) return { item: null, message: null };
  const qs = new URLSearchParams({ jewellery_type: jewelleryType, item_code: code });
  if (branchId) qs.set("branch_id", branchId);
  try {
    const res = await api.get<FaSrRepairLookup | null>(`/fa-sr/repairs/lookup?${qs.toString()}`);
    return { item: res.data ?? null, message: res.message ?? null };
  } catch {
    return { item: null, message: "Item code is not in stock" };
  }
}

export async function previewFaSrRepairNo(
  jewelleryType: string,
  branchId: string,
  repairDate: string,
): Promise<string | null> {
  if (!jewelleryType || !branchId || !repairDate) return null;
  const qs = new URLSearchParams({
    jewellery_type: jewelleryType,
    branch_id: branchId,
    repair_date: repairDate,
  });
  try {
    const res = await api.get<{ repair_no: string }>(`/fa-sr/repairs/next-no?${qs.toString()}`);
    return res.data?.repair_no ?? null;
  } catch {
    return null;
  }
}

export interface AccessoryStockFilters {
  search?: string;
  branchId?: string;
  dateFrom?: string;
  dateTo?: string;
}

export function useFaSrAccessoryBalance(filters: AccessoryStockFilters = {}) {
  const qs = new URLSearchParams();
  if (filters.search) qs.set("search", filters.search);
  if (filters.branchId) qs.set("branch_id", filters.branchId);
  if (filters.dateFrom) qs.set("date_from", filters.dateFrom);
  if (filters.dateTo) qs.set("date_to", filters.dateTo);
  const query = qs.toString();
  return useApi<FaSrAccessoryBalanceRow[]>(`/fa-sr/accessory-stock${query ? `?${query}` : ""}`);
}

export function useFaSrAccessoryItems(params: { branchId?: string; inStock?: boolean } = {}) {
  const qs = new URLSearchParams();
  if (params.branchId) qs.set("branch_id", params.branchId);
  if (params.inStock) qs.set("in_stock", "1");
  const query = qs.toString();
  return useApi<FaSrAccessoryItem[]>(`/fa-sr/accessory-items${query ? `?${query}` : ""}`);
}

export function useFaSrAccessoryDocuments(
  filters: AccessoryStockFilters & { docType?: string } = {},
) {
  const qs = new URLSearchParams();
  if (filters.docType) qs.set("doc_type", filters.docType);
  if (filters.search) qs.set("search", filters.search);
  if (filters.branchId) qs.set("branch_id", filters.branchId);
  if (filters.dateFrom) qs.set("date_from", filters.dateFrom);
  if (filters.dateTo) qs.set("date_to", filters.dateTo);
  const query = qs.toString();
  return useApi<FaSrAccessoryDocument[]>(`/fa-sr/accessory-documents${query ? `?${query}` : ""}`);
}

export function useFaSrAccessoryTransfers(filters: AccessoryStockFilters = {}) {
  const qs = new URLSearchParams();
  if (filters.search) qs.set("search", filters.search);
  if (filters.branchId) qs.set("branch_id", filters.branchId);
  if (filters.dateFrom) qs.set("date_from", filters.dateFrom);
  if (filters.dateTo) qs.set("date_to", filters.dateTo);
  const query = qs.toString();
  return useApi<FaSrAccessoryDocument[]>(`/fa-sr/accessory-stock/transfers${query ? `?${query}` : ""}`);
}

export function useFaSrAccessoryStockFileIo() {
  return useMasterFileIo("/fa-sr/accessory-stock", "accessories-stock");
}

export function useFaSrAccessoryMutations() {
  const { mutate, loading } = useApiMutation();

  const saveOpening = (input: {
    item_code: string;
    branch_id: string;
    opening_balance: number;
    price?: number | null;
    opening_date?: string | null;
  }) => mutate("/fa-sr/accessory-stock/opening", "POST", input, "Opening quantity saved");

  const createDocument = (input: FaSrAccessoryDocumentInput) =>
    mutate<FaSrAccessoryDocument>("/fa-sr/accessory-documents", "POST", input, "Document saved");

  const updateDocument = (id: string, input: FaSrAccessoryDocumentInput) =>
    mutate<FaSrAccessoryDocument>(`/fa-sr/accessory-documents/${id}`, "PUT", input, "Document updated");

  const deleteDocument = (id: string) =>
    mutate(`/fa-sr/accessory-documents/${id}`, "DELETE", undefined, "Document deleted");

  const createTransfer = (input: {
    doc_date: string;
    from_branch_id: string;
    to_branch_id: string;
    remarks?: string | null;
    lines: Array<{ item_code: string; quantity: number; unit_price?: number | null }>;
  }) => mutate<FaSrAccessoryDocument>("/fa-sr/accessory-stock/transfer", "POST", input, "Transfer saved");

  return { saveOpening, createDocument, updateDocument, deleteDocument, createTransfer, loading };
}

export async function fetchAccessoryDocNo(docType: string, docDate: string): Promise<string | null> {
  if (!docType || !docDate) return null;
  try {
    const qs = new URLSearchParams({ doc_type: docType, doc_date: docDate });
    const res = await api.get<{ doc_no: string }>(`/fa-sr/accessory-documents/next-no?${qs.toString()}`);
    return res.data?.doc_no ?? null;
  } catch {
    return null;
  }
}
