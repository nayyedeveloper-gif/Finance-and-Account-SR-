export type SalesInvoiceStatus = "draft" | "issued" | "paid" | "cancelled";

export interface SalesInvoice {
  id: string;
  organization_id: string;
  invoice_no: string;
  invoice_date: string;
  customer_name: string | null;
  customer_phone: string | null;
  total_amount: number;
  status: SalesInvoiceStatus;
  notes: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
  deleted_at?: string | null;
}

export interface SalesInvoiceInput {
  invoice_no: string;
  invoice_date: string;
  customer_name?: string | null;
  customer_phone?: string | null;
  total_amount?: number | null;
  status?: SalesInvoiceStatus;
  notes?: string | null;
}
