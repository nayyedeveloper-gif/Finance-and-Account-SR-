import { useCallback, useState } from "react";
import { api, ApiError } from "@/lib/api";
import { getAuthToken } from "@/lib/auth-token";
import { useApi, useApiMutation } from "@/lib/use-api";
import type {
  PaginatedStockItems,
  StockItem,
  StockItemInput,
  StockType,
} from "@/modules/fa-sr/types";
import { toast } from "sonner";

const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://127.0.0.1:8080/api/v1";

export function useFaSrStocks() {
  return useApi<StockType[]>("/fa-sr/stocks");
}

export function useStockImportExport(stock: string) {
  const [busy, setBusy] = useState(false);

  const exportStock = useCallback(
    async (format: "xlsx" | "csv") => {
      setBusy(true);
      try {
        const token = getAuthToken();
        const res = await fetch(
          `${API_URL}/fa-sr/stocks/${encodeURIComponent(stock)}/export?format=${format}`,
          {
            headers: {
              Accept: format === "csv" ? "text/csv" : "application/octet-stream",
              ...(token ? { Authorization: `Bearer ${token}` } : {}),
            },
            cache: "no-store",
          },
        );
        if (!res.ok) {
          const data = await res.json().catch(() => null);
          throw new Error(data?.message || "Export failed");
        }
        const cd = res.headers.get("content-disposition") || "";
        const match = cd.match(/filename\*?=(?:UTF-8''|")?([^\";]+)"?/i);
        const filename =
          (match?.[1] ? decodeURIComponent(match[1]) : null) ||
          `${stock}-export.${format}`;
        const blob = await res.blob();
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
        toast.success(`Exported ${format.toUpperCase()}`);
      } catch (e) {
        toast.error(e instanceof Error ? e.message : "Export failed");
      } finally {
        setBusy(false);
      }
    },
    [stock],
  );

  const importStock = useCallback(
    async (file: File, fresh = false) => {
      setBusy(true);
      try {
        const body = new FormData();
        body.append("file", file);
        body.append("fresh", fresh ? "1" : "0");
        const res = await api.post<{ imported: number; mode: string }>(
          `/fa-sr/stocks/${encodeURIComponent(stock)}/import`,
          body,
        );
        toast.success(res.message || `Imported ${res.data?.imported ?? 0} item(s)`);
        return res.data;
      } catch (e) {
        const msg = e instanceof ApiError ? e.message : "Import failed";
        toast.error(msg);
        return null;
      } finally {
        setBusy(false);
      }
    },
    [stock],
  );

  return { exportStock, importStock, busy };
}

export function useStockItems(
  stock: string | null,
  params: { search?: string; branch?: string; page?: number; perPage?: number },
) {
  const qs = new URLSearchParams();
  if (params.search) qs.set("search", params.search);
  if (params.branch) qs.set("branch", params.branch);
  if (params.page) qs.set("page", String(params.page));
  if (params.perPage) qs.set("per_page", String(params.perPage));
  const query = qs.toString();

  return useApi<PaginatedStockItems>(
    stock
      ? `/fa-sr/stocks/${encodeURIComponent(stock)}/items${query ? `?${query}` : ""}`
      : null,
  );
}

export function useStockItemMutations(stock: string) {
  const { mutate, loading } = useApiMutation();

  const createItem = (input: StockItemInput) =>
    mutate<StockItem>(`/fa-sr/stocks/${encodeURIComponent(stock)}/items`, "POST", input, "Created");

  const updateItem = (id: string, input: Partial<StockItemInput>) =>
    mutate<StockItem>(
      `/fa-sr/stocks/${encodeURIComponent(stock)}/items/${id}`,
      "PUT",
      input,
      "Updated",
    );

  const deleteItem = (id: string) =>
    mutate<void>(
      `/fa-sr/stocks/${encodeURIComponent(stock)}/items/${id}`,
      "DELETE",
      undefined,
      "Deleted",
    );

  return { createItem, updateItem, deleteItem, loading };
}
