"use client";

import { useEffect, useMemo, useState } from "react";
import {
  useFaSrAccessoryItems,
  useFaSrBranches,
  useFaSrSalesInvoice,
  useFaSrSalesInvoiceMutations,
} from "@/modules/fa-sr/hooks";
import type { FaSrAccessoryInvoiceLine, FaSrBranch } from "@/modules/fa-sr/types";
import type { SalesInvoiceDrawerRequest } from "@/modules/fa-sr/components/sales-invoice-drawer";
import {
  useInventoryBranchScope,
  useScopedBranchOptions,
} from "@/modules/fa-sr/use-inventory-branch-scope";
import { FaSrSideDrawer } from "@/modules/fa-sr/components/fa-sr-side-drawer";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { FilterField } from "@/components/layout/filter-bar";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { trField } from "@/lib/i18n/i18n-store";
import { toast } from "sonner";

const branchLabel = (b: FaSrBranch): string => b.mtl_shop_no?.trim() || b.name;
const emptyLine = (): FaSrAccessoryInvoiceLine => ({
  item_code: "",
  item_name: "",
  unit: "pcs",
  quantity: 1,
  unit_price: 0,
  amount: 0,
});

export function AccessorySalesInvoiceDrawer({
  request,
  onClose,
  onSaved,
}: {
  request: SalesInvoiceDrawerRequest | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const open = !!request;
  const readOnly = request?.mode === "view";
  const { data: existing } = useFaSrSalesInvoice(request?.id ?? null);
  const { data: branches } = useFaSrBranches();
  const { lockedBranchId } = useInventoryBranchScope();
  const { createInvoice, updateInvoice, loading } = useFaSrSalesInvoiceMutations();

  const [invoiceNo, setInvoiceNo] = useState("");
  const [invoiceDate, setInvoiceDate] = useState("");
  const [branchId, setBranchId] = useState("");
  const [bookTarget, setBookTarget] = useState("cash_book");
  const [customerName, setCustomerName] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [discount, setDiscount] = useState("0");
  const [lines, setLines] = useState<FaSrAccessoryInvoiceLine[]>([emptyLine()]);

  const items = useFaSrAccessoryItems({ branchId: branchId || undefined, inStock: !readOnly });
  const branchOptions = useScopedBranchOptions(
    useMemo(
      () =>
        (branches ?? []).map((b) => ({
          value: b.id,
          label: branchLabel(b),
        })),
      [branches],
    ),
  );

  useEffect(() => {
    if (!open) return;
    if (existing && request?.id) {
      setInvoiceNo(existing.invoice_no);
      setInvoiceDate(existing.invoice_date?.slice(0, 10) ?? "");
      setBranchId(existing.branch_id ?? lockedBranchId ?? "");
      setBookTarget(
        existing.book_type === "Director Office Book" ? "director_office_book" : "cash_book",
      );
      setCustomerName(existing.customer_name ?? "");
      setCustomerPhone(existing.customer_phone ?? "");
      setDiscount(String(existing.discount_amount ?? 0));
      setLines(existing.accessory_lines?.length ? existing.accessory_lines : [emptyLine()]);
      return;
    }
    const today = new Date().toISOString().slice(0, 10);
    setInvoiceNo(`ACC-${today.replace(/-/g, "")}-${String(Date.now()).slice(-4)}`);
    setInvoiceDate(today);
    setBranchId(lockedBranchId ?? "");
    setBookTarget("cash_book");
    setCustomerName("");
    setCustomerPhone("");
    setDiscount("0");
    setLines([emptyLine()]);
  }, [open, existing, request?.id, lockedBranchId]);

  const saleAmount = lines.reduce((s, line) => s + Number(line.quantity || 0) * Number(line.unit_price || 0), 0);
  const due = Math.max(0, saleAmount - (Number(discount) || 0));

  const updateLine = (index: number, patch: Partial<FaSrAccessoryInvoiceLine>) => {
    setLines((cur) =>
      cur.map((line, i) => {
        if (i !== index) return line;
        const next = { ...line, ...patch };
        const item = (items.data ?? []).find((it) => it.item_code === next.item_code);
        if (item && patch.item_code) {
          next.item_name = item.item_name;
          next.unit = item.unit;
          if (patch.unit_price == null) next.unit_price = item.price;
        }
        next.amount = Number(next.quantity || 0) * Number(next.unit_price || 0);
        return next;
      }),
    );
  };

  const save = async () => {
    if (!invoiceNo || !invoiceDate || !branchId || !customerName || !customerPhone) {
      toast.error(trField("Invoice number, date, warehouse, customer, and phone are required."));
      return;
    }
    if (due <= 0) {
      toast.error(trField("Voucher amount must be greater than zero."));
      return;
    }
    const payload = {
      metal_type: "accessories" as const,
      invoice_no: invoiceNo,
      invoice_date: invoiceDate,
      branch_id: branchId,
      channel: "offline" as const,
      book_type: bookTarget === "director_office_book" ? "Director Office Book" : "Cash Book",
      customer_name: customerName,
      customer_phone: customerPhone,
      discount_amount: Number(discount) || 0,
      sale_amount: saleAmount,
      total_due_voucher: due,
      sale_reason: { normal: { on: true } },
      lines: lines.map((line) => ({
        item_code: line.item_code,
        quantity: Number(line.quantity),
        unit_price: Number(line.unit_price),
        unit: line.unit,
      })),
      payments: [
        {
          account_id: "4000",
          account_name: "Sale - Store",
          paid_type: "Cash",
          bank_code: null,
          bank_name: null,
          holder_name: null,
          bank_account: null,
          receipt: due,
          payment: 0,
          remark: null,
        },
      ],
    };
    const saved = request?.id
      ? await updateInvoice(request.id, payload)
      : await createInvoice(payload);
    if (saved) {
      onSaved();
      onClose();
    }
  };

  const title = !request?.id
    ? `+ ${trField("New Sale Invoice")}`
    : `${readOnly ? trField("View") : trField("Edit")} — ${invoiceNo || "…"}`;

  return (
    <FaSrSideDrawer
      open={open}
      onClose={onClose}
      kicker={trField("Accessories Sale Invoice")}
      title={title}
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            {readOnly ? trField("Close") : trField("Cancel")}
          </Button>
          {!readOnly ? (
            <Button disabled={loading} onClick={() => void save()}>
              {trField("Save")}
            </Button>
          ) : null}
        </>
      }
    >
      <div className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <FilterField label={trField("Invoice No")}>
            <Input value={invoiceNo} disabled={readOnly} onChange={(e) => setInvoiceNo(e.target.value)} />
          </FilterField>
          <FilterField label={trField("Date")}>
            <Input type="date" value={invoiceDate} disabled={readOnly} onChange={(e) => setInvoiceDate(e.target.value)} />
          </FilterField>
          <FilterField label={trField("Warehouse")}>
            <Select value={branchId} onValueChange={setBranchId} disabled={readOnly || !!lockedBranchId}>
              <SelectTrigger>
                <SelectValue placeholder={trField("Select warehouse")} />
              </SelectTrigger>
              <SelectContent>
                {branchOptions.map((b) => (
                  <SelectItem key={b.value} value={b.value}>
                    {b.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </FilterField>
          <FilterField label={trField("Book")}>
            <Select value={bookTarget} onValueChange={setBookTarget} disabled={readOnly}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="cash_book">Cash Book</SelectItem>
                <SelectItem value="director_office_book">Director Office Book</SelectItem>
              </SelectContent>
            </Select>
          </FilterField>
          <FilterField label={trField("Customer")}>
            <Input value={customerName} disabled={readOnly} onChange={(e) => setCustomerName(e.target.value)} />
          </FilterField>
          <FilterField label={trField("Phone")}>
            <Input value={customerPhone} disabled={readOnly} onChange={(e) => setCustomerPhone(e.target.value)} />
          </FilterField>
          <FilterField label={trField("Discount")}>
            <Input value={discount} disabled={readOnly} onChange={(e) => setDiscount(e.target.value)} />
          </FilterField>
          <FilterField label={trField("Amount due")}>
            <Input value={due.toLocaleString("en-US")} disabled />
          </FilterField>
        </div>
        <div className="space-y-2">
          {lines.map((line, index) => (
            <div key={index} className="grid gap-2 rounded-lg border p-3 sm:grid-cols-5">
              <Select
                value={line.item_code || "__none__"}
                onValueChange={(v) => updateLine(index, { item_code: v === "__none__" ? "" : v })}
                disabled={readOnly}
              >
                <SelectTrigger className="sm:col-span-2">
                  <SelectValue placeholder={trField("In-stock item")} />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="__none__">{trField("Select item")}</SelectItem>
                  {(items.data ?? []).map((item) => (
                    <SelectItem key={item.item_code} value={item.item_code}>
                      {item.item_code} · {item.item_name} ({item.closing_balance ?? 0})
                    </SelectItem>
                  ))}
                  {readOnly && line.item_code && !(items.data ?? []).some((it) => it.item_code === line.item_code) ? (
                    <SelectItem value={line.item_code}>{line.item_code}</SelectItem>
                  ) : null}
                </SelectContent>
              </Select>
              <Input
                type="number"
                value={line.quantity}
                disabled={readOnly}
                onChange={(e) => updateLine(index, { quantity: Number(e.target.value) })}
              />
              <Input
                type="number"
                value={line.unit_price}
                disabled={readOnly}
                onChange={(e) => updateLine(index, { unit_price: Number(e.target.value) })}
              />
              <div className="flex items-center justify-between text-sm tabular-nums">
                {Number(line.amount || 0).toLocaleString("en-US")}
                {!readOnly && lines.length > 1 ? (
                  <Button variant="ghost" size="sm" onClick={() => setLines((cur) => cur.filter((_, i) => i !== index))}>
                    {trField("Remove")}
                  </Button>
                ) : null}
              </div>
            </div>
          ))}
          {!readOnly ? (
            <Button variant="outline" size="sm" onClick={() => setLines((cur) => [...cur, emptyLine()])}>
              {trField("Add line")}
            </Button>
          ) : null}
        </div>
        <p className="text-xs text-muted-foreground">
          {trField("Saving issues accessory quantity and posts the receipt to Sale - Store.")}
        </p>
      </div>
    </FaSrSideDrawer>
  );
}
