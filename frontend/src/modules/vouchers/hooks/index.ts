import { useApi, useApiMutation } from "@/lib/use-api";
import type { SalesInvoice, SalesInvoiceInput } from "@/modules/vouchers/types";

export function useVouchersSalesInvoices(search?: string, status?: string) {
  const params = new URLSearchParams();
  if (search) params.set("search", search);
  if (status) params.set("status", status);
  const qs = params.toString();
  return useApi<SalesInvoice[]>(`/vouchers/sales-invoices${qs ? `?${qs}` : ""}`);
}

export function useVouchersSalesInvoiceMutations() {
  const { mutate, loading } = useApiMutation();

  const createInvoice = (input: SalesInvoiceInput) =>
    mutate<SalesInvoice>("/vouchers/sales-invoices", "POST", input, "Invoice created");

  const updateInvoice = (id: string, input: SalesInvoiceInput) =>
    mutate<SalesInvoice>(`/vouchers/sales-invoices/${id}`, "PUT", input, "Invoice updated");

  const deleteInvoice = (id: string) =>
    mutate(`/vouchers/sales-invoices/${id}`, "DELETE", undefined, "Invoice deleted");

  return { createInvoice, updateInvoice, deleteInvoice, loading };
}
