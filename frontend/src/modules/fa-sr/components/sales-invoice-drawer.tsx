"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  lookupSaleInvoiceItem,
  useFaSrAccountingMasters,
  useFaSrBranches,
  useFaSrMetalInventories,
  useFaSrOpenSaleAdvances,
  useFaSrSalesInvoice,
  useFaSrSalesInvoiceMutations,
} from "@/modules/fa-sr/hooks";
import { SegmentedPillToggle } from "@/modules/fa-sr/components/segmented-pill-toggle";
import { EmployeeSearchSelect, BRAND_AMBASSADOR_POSITION } from "@/modules/fa-sr/components/employee-search-select";
import {
  SaleAdvanceVoucherDrawer,
  type SaleAdvanceDrawerRequest,
} from "@/modules/fa-sr/components/sale-advance-voucher-drawer";
import {
  NRC_CITIZENSHIPS,
  NRC_STATES,
  NRC_TOWNSHIPS,
  type NrcParts,
  composeNrc,
  normalizeBurmeseNrc,
  parseNrc,
  partialNrcText,
  toMmDigits,
} from "@/modules/fa-sr/nrc-data";
import {
  getTownshipsForRegion,
  MYANMAR_REGIONS,
} from "@/modules/fa-sr/myanmar-locations";
import {
  type DraftRow,
  type PaymentDraft,
  derive,
  formatGoldGram,
  gramOfForMetal,
  usesExactGoldGram,
  emptyDraft,
  emptyPayment,
  formatAmountInput,
  formatMoney,
  fromApi,
  normalizePhone,
  parseAmountInput,
  round2,
  PHONE_CHARS,
  patchPayment,
  payloadOf,
  applyDiscountAmount,
  applyDiscountPercent,
  seedVoucherFromCalc,
  withGoldWeights,
  withItemWeights,
  withMetalComputed,
  withPlatinumWeights,
} from "@/modules/fa-sr/components/sales-invoice-model";
import { assessPhone } from "@/modules/fa-sr/phone";
import {
  PhoneHelper,
  PhoneOverrideCheck,
} from "@/modules/fa-sr/components/phone-field";
import type { FaSrInvoiceMetal } from "@/modules/fa-sr/types";
import { invoiceMetalLabel, isGoldSaleMetal } from "@/modules/fa-sr/jewellery-type-config";
import {
  filterAcGoldPickerRows,
  goldAcItemLabel,
} from "@/modules/fa-sr/gold-ac-item-label";
import type { SearchableSelectOption } from "@/components/ui/searchable-select";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DecimalInput } from "@/modules/fa-sr/components/decimal-input";
import {
  CalcWeightRow,
  ManualWeightRow,
} from "@/modules/fa-sr/components/weight-rows";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { TruncatedText } from "@/components/ui/truncated-text";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Loader2, Pencil, Plus, Trash2, X } from "lucide-react";
import { useAuthStore } from "@/lib/auth-store";
import { trField } from "@/lib/i18n/i18n-store";
import { useInventoryBranchScope } from "@/modules/fa-sr/use-inventory-branch-scope";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import { useStaffEditWindow } from "@/modules/fa-sr/use-staff-edit-window";
import { StaffEditWindowNotice } from "@/modules/fa-sr/components/staff-edit-window-notice";

export type SalesInvoiceDrawerRequest = {
  /** null id = create */
  id: string | null;
  mode: "view" | "edit";
  /** Metal variant of the invoice; defaults to "diamond". */
  metal?: FaSrInvoiceMetal;
};

interface Props {
  request: SalesInvoiceDrawerRequest | null;
  onClose: () => void;
  onSaved: () => void;
}

const CHANNEL_OPTIONS = [
  { value: "offline", label: "Offline" },
  { value: "online", label: "Online" },
];

const PAID_TYPE_OPTIONS = [
  { value: "Cash", label: "Cash" },
  { value: "Bank", label: "Bank" },
  { value: "Advance", label: "Advance" },
  { value: "Credit", label: "Credit" },
];

const ADVANCE_COA_LABEL: Record<string, string> = {
  "2003": "Sale Advance",
  "2037": "Sale Advance-DO",
};

const BOOK_TYPE_OPTIONS = [
  { value: "Cash Book", label: "Cash Book" },
  { value: "Director Office Book", label: "Director Office Book" },
];

const OPERATION_GROUP_OPTIONS = [
  { value: "Operation Sale", label: "Operation Sale" },
  { value: "Key Account Sale", label: "Key Account Sale" },
];

const REASON_ROWS = [
  { key: "normal", label: "ပုံမှန်အရောင်း" },
  { key: "promotion", label: "Promotion အရောင်း" },
] as const;

function Field({
  label,
  children,
  required,
  errKey,
  error,
  className,
}: {
  label: string;
  children: React.ReactNode;
  required?: boolean;
  errKey?: string;
  error?: string;
  className?: string;
}) {
  return (
    <div className={cn("space-y-1", className)} data-vfield={errKey}>
      <Label className="text-xs text-muted-foreground">
        {label} {required ? <span className="text-destructive">*</span> : null}
      </Label>
      {children}
      {error ? (
        <p className="text-[10px] font-medium text-rose-600 dark:text-rose-400">{error}</p>
      ) : null}
    </div>
  );
}

function ReadOnly({ value }: { value: string | number | null | undefined }) {
  return (
    <div className="flex h-9 items-center rounded-md border border-border/60 bg-muted/40 px-3 text-sm text-foreground">
      <TruncatedText>
        {value === null || value === undefined || value === "" ? "—" : value}
      </TruncatedText>
    </div>
  );
}

function PayCell({
  label,
  span,
  title,
  errKey,
  error,
  children,
}: {
  label: string;
  span: string;
  title?: string | null;
  errKey?: string;
  error?: string;
  children: React.ReactNode;
}) {
  const cell = (
    <div className={cn("min-w-0", span)} data-vfield={errKey}>
      <div className="mb-0.5 text-[10px] text-muted-foreground">{label}</div>
      {children}
      {error ? (
        <p className="mt-0.5 text-[10px] font-medium text-rose-600 dark:text-rose-400">{error}</p>
      ) : null}
    </div>
  );
  if (!title) return cell;
  return (
    <Tooltip>
      <TooltipTrigger render={cell} />
      <TooltipContent className="max-w-xs whitespace-normal">{title}</TooltipContent>
    </Tooltip>
  );
}

const inputCls = "h-9 text-sm";
const numCls = "h-9 text-sm text-right tabular-nums";



export function SalesInvoiceDrawer({ request, onClose, onSaved }: Props) {
  const rendered = request !== null;
  const [visible, setVisible] = useState(false);
  const [mode, setMode] = useState<"view" | "edit">("edit");
  const [row, setRow] = useState<DraftRow | null>(null);
  const [nrc, setNrc] = useState<NrcParts>({ state: "", township: "", citizenship: "", digits: "" });
  const [nrcMode, setNrcMode] = useState<"registered" | "other">("registered");
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [advanceReq, setAdvanceReq] = useState<SaleAdvanceDrawerRequest | null>(null);
  const [verrs, setVerrs] = useState<Record<string, string>>({});
  const [phoneOverride, setPhoneOverride] = useState(false);
  const verr = (k: string) => verrs[k];

  useEffect(() => {
    setPhoneOverride(assessPhone(row?.customer_phone) === "unusual");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [row?.id]);
  const errCls = "border-rose-500 focus-visible:ring-rose-500/40";
  const scrollToFirstError = (errors: Record<string, string>) => {
    const first = Object.keys(errors)[0];
    if (!first) return;
    requestAnimationFrame(() => {
      document
        .querySelector(`[data-vfield="${first}"]`)
        ?.scrollIntoView({ behavior: "smooth", block: "center" });
    });
  };

  const dirtyRef = useRef(false);
  /** Branch of the item picked this session — stale item is cleared on branch switch. */
  const itemBranchRef = useRef<string | null>(null);

  const invoiceId = request?.id ?? null;
  const { data: invoice, loading: initialLoading } = useFaSrSalesInvoice(rendered ? invoiceId : null);
  const { createInvoice, updateInvoice, loading: saving } = useFaSrSalesInvoiceMutations();
  const { data: branches } = useFaSrBranches();
  const { lockedBranchId, lockedBranchLabel, isBranchLocked } = useInventoryBranchScope();
  const metal: FaSrInvoiceMetal = row?.metal_type ?? request?.metal ?? "diamond";
  const stockBranchId = lockedBranchId ?? row?.branch_id ?? undefined;
  const { data: inventories } = useFaSrMetalInventories(metal, {
    stockView: "in_stock",
    branchId: stockBranchId,
  });
  const { data: coaRows } = useFaSrAccountingMasters("chart-of-accounts");
  const { data: bankRows } = useFaSrAccountingMasters("bank-accounts");
  const authUser = useAuthStore((s) => s.user);
  const canUseAdvance =
    !!authUser?.is_super_admin ||
    (authUser?.permissions ?? []).includes("fa_sr.sale_advance.view");
  const { data: openAdvances } = useFaSrOpenSaleAdvances(canUseAdvance, {
    branchId: row?.branch_id ?? lockedBranchId,
  });
  const bookTypes = useMemo(() => {
    const legacy =
      row?.book_type && !BOOK_TYPE_OPTIONS.some((o) => o.value === row.book_type)
        ? [{ value: row.book_type, label: row.book_type }]
        : [];
    return [...BOOK_TYPE_OPTIONS, ...legacy];
  }, [row?.book_type]);

  const isNew = invoiceId === null;
  const editable = mode === "edit";
  const { canEdit: staffCanEdit } = useStaffEditWindow(
    isNew ? null : invoice?.created_at,
  );

  useEffect(() => {
    if (!request) return;
    setMode(request.mode);
    setRow(
      request.id === null
        ? {
            ...emptyDraft(),
            metal_type: request.metal ?? "diamond",
            ...(lockedBranchId ? { branch_id: lockedBranchId } : {}),
          }
        : null,
    );
    setNrc({ state: "", township: "", citizenship: "", digits: "" });
    setNrcMode("registered");
    itemBranchRef.current = null;
    dirtyRef.current = false;
    const t = requestAnimationFrame(() => setVisible(true));
    return () => cancelAnimationFrame(t);
  }, [request, lockedBranchId]);

  // Staff: keep invoice branch locked to their assigned shop.
  useEffect(() => {
    if (!isBranchLocked || !lockedBranchId || !row) return;
    if (row.branch_id === lockedBranchId) return;
    if (!isNew) return;
    setRow((prev) => (prev ? { ...prev, branch_id: lockedBranchId } : prev));
  }, [isBranchLocked, lockedBranchId, isNew, row?.branch_id]);

  useEffect(() => {
    if (!visible) {
      const t = setTimeout(() => {
        if (!visible) onClose();
      }, 200);
      return () => clearTimeout(t);
    }
  }, [visible, onClose]);

  useEffect(() => {
    if (invoice && request?.id) {
      const draft = fromApi(invoice);
      // Older platinum invoices may have RTS gram but empty weight-table grams.
      const hydrated =
        draft.metal_type === "platinum" &&
        draft.w_gold_gram == null &&
        draft.ready_to_sale_gram != null
          ? withPlatinumWeights(draft)
          : draft;
      setRow(hydrated);
      const parsed = parseNrc(draft.nrc_no);
      setNrc(
        parsed ?? {
          state: "",
          township: "",
          citizenship: "",
          digits: "",
        },
      );
      setNrcMode(parsed || !draft.nrc_no?.trim() ? "registered" : "other");
      dirtyRef.current = false;
    }
  }, [invoice, request?.id]);

  const patch = (partial: Partial<DraftRow>) => {
    if (!editable) return;
    dirtyRef.current = true;
    setRow((prev) => {
      if (!prev) return prev;
      let next = withMetalComputed({ ...prev, ...partial });
      if (usesExactGoldGram(next.metal_type)) {
        if ("item_kyat" in partial || "item_pe" in partial || "item_ywe" in partial) {
          next = {
            ...next,
            w_gold_gram:
              gramOfForMetal(next.metal_type, next.item_kyat, next.item_pe, next.item_ywe) ??
              next.w_gold_gram,
          };
        }
        if (
          "wastage_kyat" in partial ||
          "wastage_pe" in partial ||
          "wastage_ywe" in partial
        ) {
          next = {
            ...next,
            w_deduction_gram:
              gramOfForMetal(
                next.metal_type,
                next.wastage_kyat,
                next.wastage_pe,
                next.wastage_ywe,
              ) ?? next.w_deduction_gram,
          };
        }
      }
      return next;
    });
  };

  /** NRC sub-field change — recomposes the stored normalized code. */
  const patchNrc = (partial: Partial<NrcParts>) => {
    if (!editable) return;
    dirtyRef.current = true;
    setNrc((prev) => {
      const next = { ...prev, ...partial };
      // changing state clears an incompatible township
      if (partial.state !== undefined && partial.state !== prev.state) {
        const tw = NRC_TOWNSHIPS.find((t) => t.mm === next.township || t.en === next.township);
        const st = NRC_STATES.find((s) => s.mm === next.state || s.en === next.state);
        if (tw && st && tw.state !== st.value) next.township = "";
      }
      setRow((r) =>
        r ? { ...r, nrc_no: composeNrc(next) ?? partialNrcText(next) } : r,
      );
      return next;
    });
  };

  const requestClose = () => {
    if (editable && dirtyRef.current) {
      setConfirmDiscard(true);
      return;
    }
    setVisible(false);
  };

  const d = useMemo(() => (row ? derive(row) : null), [row]);

  /** Receipt/payment totals + advance split for the view-mode ledger table. */
  const payTotals = useMemo(() => {
    const pays = row?.payments ?? [];
    const receiptsOf = (pred: (p: PaymentDraft) => boolean) =>
      pays.filter(pred).reduce((s, p) => s + Number(p.receipt ?? 0), 0);
    return {
      receipt: receiptsOf((p) => p.paid_type !== "Credit"),
      payment: pays.reduce((s, p) => s + Number(p.payment ?? 0), 0),
      advance: receiptsOf((p) => p.paid_type === "Advance"),
      credit: receiptsOf((p) => p.paid_type === "Credit"),
      newPaid: receiptsOf((p) => p.paid_type !== "Advance" && p.paid_type !== "Credit"),
    };
  }, [row?.payments]);

  const branchOptions = useMemo(() => {
    const opts = (branches ?? []).map((b) => ({
      value: b.id,
      label: b.mtl_shop_no?.trim() || b.name,
    }));
    if (isBranchLocked && lockedBranchId) {
      const filtered = opts.filter((b) => b.value === lockedBranchId);
      if (filtered.length === 0) {
        return [
          {
            value: lockedBranchId,
            label: lockedBranchLabel?.trim() || lockedBranchId,
          },
        ];
      }
      return filtered;
    }
    return opts;
  }, [branches, isBranchLocked, lockedBranchId, lockedBranchLabel]);

  const itemCodeOptions = useMemo(() => {
    const seen = new Set<string>();
    const opts: SearchableSelectOption[] = [];
    if (metal === "gold-ac") {
      const pickerRows = filterAcGoldPickerRows(
        inventories,
        lockedBranchId ?? row?.branch_id,
      );
      for (const inv of pickerRows) {
        const code = inv.item_code?.trim();
        if (!code || seen.has(code)) continue;
        seen.add(code);
        const label = inv.display_label?.trim() || goldAcItemLabel(inv);
        const gram =
          inv.original_gram == null
            ? "—"
            : formatGoldGram(Number(inv.original_gram), "gold-ac");
        const qty = inv.closing_qty == null ? "—" : String(inv.closing_qty);
        const prefix = inv.density_prefix?.trim() || "—";
        opts.push({
          value: code,
          label: (
            <span className="flex min-w-0 flex-col">
              <span>{label}</span>
              <span className="text-xs text-muted-foreground">
                {prefix} · {gram} g · qty {qty}
              </span>
            </span>
          ),
          searchKeywords: `${label} ${code} ${prefix} ${gram} ${qty}`,
        });
      }
      if (row?.item_code && !seen.has(row.item_code)) {
        const label =
          row.display_label?.trim() ||
          goldAcItemLabel({
            item_kyat: row.item_kyat,
            item_pe: row.item_pe,
            item_ywe: row.item_ywe,
          });
        opts.unshift({
          value: row.item_code,
          label,
          searchKeywords: `${label} ${row.item_code}`,
        });
      }
      return opts;
    }
    for (const inv of inventories ?? []) {
      const code = inv.item_code?.trim();
      if (code && !seen.has(code)) {
        seen.add(code);
        opts.push({ value: code, label: code });
      }
    }
    // keep the invoice's own item selectable even when already sold out
    if (row?.item_code && !seen.has(row.item_code)) {
      opts.unshift({ value: row.item_code, label: row.item_code });
    }
    return opts;
  }, [
    inventories,
    lockedBranchId,
    metal,
    row?.branch_id,
    row?.display_label,
    row?.item_code,
    row?.item_kyat,
    row?.item_pe,
    row?.item_ywe,
  ]);

  const nrcStateOptions = useMemo(
    () =>
      NRC_STATES.map((s) => ({
        value: s.mm,
        label: `${s.mm} — ${s.stateMm}`,
        searchKeywords: `${s.en} ${s.stateEn}`,
      })),
    [],
  );

  const nrcTownshipOptions = useMemo(() => {
    const st = NRC_STATES.find((s) => s.mm === nrc.state || s.en === nrc.state);
    if (!st) return [];
    return NRC_TOWNSHIPS.filter((t) => t.state === st.value).map((t) => ({
      value: t.mm,
      label: `(${t.en}) ${t.mm}`,
      searchKeywords: `${t.en} ${t.mm}`,
    }));
  }, [nrc.state]);

  const nrcCitizenOptions = useMemo(
    () =>
      NRC_CITIZENSHIPS.map((c) => ({
        value: c.mm,
        label: `(${c.en}) ${c.mm}`,
        searchKeywords: c.en,
      })),
    [],
  );

  const coaOptions = useMemo(
    () =>
      (coaRows ?? [])
        .filter((r) => r.account_id)
        .map((r) => ({
          value: r.account_id!,
          label: `${r.account_id} — ${r.account_name ?? ""}`,
        })),
    [coaRows],
  );

  const bankOptions = useMemo(
    () =>
      (bankRows ?? [])
        .filter((r) => r.bank_code)
        .map((r) => ({
          value: r.bank_code!,
          label: `${r.bank_code} — ${r.bank_name ?? ""}`,
        })),
    [bankRows],
  );

  const regionOptions = useMemo(() => {
    const opts = MYANMAR_REGIONS.map((r) => ({
      value: r.value,
      label: r.label,
      searchKeywords: r.label,
    }));
    if (
      row?.state_region &&
      !MYANMAR_REGIONS.some((r) => r.value === row.state_region)
    ) {
      opts.unshift({
        value: row.state_region,
        label: row.state_region,
        searchKeywords: row.state_region,
      });
    }
    return opts;
  }, [row?.state_region]);

  const townshipOptions = useMemo(() => {
    const townships = getTownshipsForRegion(row?.state_region ?? "");
    const opts = townships.map((t) => ({
      value: t.value,
      label: t.label,
      searchKeywords: t.label,
    }));
    if (row?.township && !townships.some((t) => t.value === row.township)) {
      opts.unshift({
        value: row.township,
        label: row.township,
        searchKeywords: row.township,
      });
    }
    return opts;
  }, [row?.state_region, row?.township]);

  const onItemCode = async (code: string) => {
    patch({ item_code: code || null });
    if (!code) return;
    const info = await lookupSaleInvoiceItem(code, metal);
    if (!info) {
      toast.error(
        isBranchLocked
          ? "Item code is not in stock at your assigned branch"
          : "Item code not found in stock inventory",
      );
      return;
    }
    if (
      isBranchLocked &&
      lockedBranchId &&
      info.branch_id &&
      info.branch_id !== lockedBranchId
    ) {
      toast.error("You can only sell items in stock at your assigned branch");
      patch({
        item_code: null,
        display_label: null,
        inventory_id: null,
      });
      return;
    }
    itemBranchRef.current = info.branch_id ?? null;
    setRow((prev) => {
      if (!prev) return prev;
      let next: DraftRow = {
        ...prev,
        item_code: code,
        display_label:
          info.display_label ??
          (metal === "gold-ac"
            ? goldAcItemLabel({
                item_kyat: info.item_kyat,
                item_pe: info.item_pe,
                item_ywe: info.item_ywe,
              })
            : null),
        inventory_id: info.inventory_id,
        item_category: info.item_category ?? null,
        item_name: info.item_name ?? null,
        density: info.density ?? null,
        density_prefix: info.density_prefix ?? null,
        gold_price: info.gold_price ?? info.gold_rate ?? null,
        item_gram: info.w_gold_gram ?? prev.item_gram,
        production_type: info.production_type ?? null,
        goldsmith_date: info.goldsmith_date ?? null,
        diamond_qty: info.diamond_qty ?? null,
        gem_qty: info.gem_qty ?? null,
        diamond_carat: info.diamond_carat ?? null,
        gem_carat: info.gem_carat ?? null,
        item_total_gram: info.total_gram ?? null,
        ready_to_sale_price: info.ready_to_sale_price ?? null,
        item_kyat: info.item_kyat ?? null,
        item_pe: info.item_pe ?? null,
        item_ywe: info.item_ywe ?? null,
        wastage_kyat: info.wastage_kyat ?? null,
        wastage_pe: info.wastage_pe ?? null,
        wastage_ywe: info.wastage_ywe ?? null,
        w_gold_gram: info.w_gold_gram ?? null,
        w_deduction_gram: info.w_deduction_gram ?? null,
        gold_rate: info.gold_rate ?? prev.gold_rate,
        fee_other_amount: info.fee_other_amount ?? prev.fee_other_amount,
        let_khar_wastage: info.let_khar_wastage ?? null,
        let_lee_wastage: info.let_lee_wastage ?? null,
        let_khar_fee: info.let_khar_fee ?? null,
        let_lee_fee: info.let_lee_fee ?? null,
        ready_to_sale_gram: info.ready_to_sale_gram ?? null,
        pe1_gram_price: info.pe1_gram_price ?? null,
        branch_id: lockedBranchId ?? prev.branch_id ?? info.branch_id ?? null,
      };
      if (metal === "diamond") {
        next = withItemWeights(next);
        if (info.ready_to_sale_price != null) {
          next = { ...next, diamond_cost_calc: info.ready_to_sale_price };
        }
      } else if (metal === "platinum") {
        next = withPlatinumWeights(next);
      } else if (isGoldSaleMetal(metal)) {
        next = withGoldWeights(next);
      }
      next = withMetalComputed(next);
      // Seed voucher = calculation so totals/tax are live and Discount starts at 0.
      next = seedVoucherFromCalc(next);
      return next;
    });
    dirtyRef.current = true;
  };

  const patchPay = (key: string, partial: Partial<PaymentDraft>) => {
    if (!editable) return;
    dirtyRef.current = true;
    setRow((prev) => (prev ? patchPayment(prev, key, partial) : prev));
  };

  // Raw text while a money input is focused; comma format + round(2dp) on blur.
  const [amountEdit, setAmountEdit] = useState<{
    key: string;
    field: "receipt" | "payment";
    text: string;
  } | null>(null);

  /** Flashes "Capped at available balance" under the input that hit the cap. */
  const [capFlash, setCapFlash] = useState<{
    key: string;
    field: "receipt" | "payment";
    max: number;
  } | null>(null);
  const capFlashTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const flashCap = (key: string, field: "receipt" | "payment", max: number) => {
    setCapFlash({ key, field, max });
    if (capFlashTimer.current) clearTimeout(capFlashTimer.current);
    capFlashTimer.current = setTimeout(() => setCapFlash(null), 2200);
  };

  const amountInputProps = (
    key: string,
    field: "receipt" | "payment",
    value: number | null,
    max: number | null = null,
  ) => ({
    value:
      amountEdit?.key === key && amountEdit.field === field
        ? amountEdit.text
        : formatAmountInput(value),
    onFocus: () =>
      setAmountEdit({ key, field, text: value == null ? "" : String(value) }),
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => {
      const text = e.target.value.replace(/[^\d.-]/g, "");
      let parsed = parseAmountInput(text);
      let display = text;
      if (max !== null && parsed !== null) {
        const clamped = Math.max(0, Math.min(parsed, max));
        if (clamped !== parsed) {
          parsed = clamped;
          display = String(clamped);
          flashCap(key, field, max);
        }
      }
      setAmountEdit({ key, field, text: display });
      patchPay(key, { [field]: parsed } as Partial<PaymentDraft>);
    },
    onBlur: () => {
      const capped = max !== null && value !== null ? Math.min(value, max) : value;
      patchPay(key, { [field]: round2(capped) } as Partial<PaymentDraft>);
      setAmountEdit(null);
    },
  });

  const onCoaSelect = (key: string, accountId: string) => {
    const coa = (coaRows ?? []).find((r) => r.account_id === accountId);
    patchPay(key, { account_id: accountId || null, account_name: coa?.account_name ?? null });
  };

  const onBankSelect = (key: string, bankCode: string) => {
    const bank = (bankRows ?? []).find((r) => r.bank_code === bankCode);
    patchPay(key, {
      bank_code: bankCode || null,
      bank_name: bank?.bank_name ?? null,
      holder_name: bank?.holder_name ?? null,
      bank_account: bank?.account_no ?? null,
    });
  };

  /**
   * Open advances earmarked for this invoice's metal. Vouchers already linked
   * on a payment row stay visible regardless of category so the picker never
   * loses its current selection.
   */
  const advancePool = useMemo(() => {
    const all = openAdvances ?? [];
    const linkedIds = new Set(
      (row?.payments ?? [])
        .map((p) => p.sale_advance_voucher_id)
        .filter((x): x is string => !!x),
    );
    const invoiceBranch = row?.branch_id ?? lockedBranchId;
    return all.filter((v) => {
      const metalOk =
        v.jewellery_type === metal ||
        !v.jewellery_type ||
        linkedIds.has(v.id);
      if (!metalOk) return false;
      // Advances may only be spent at the branch where they were received.
      if (invoiceBranch && v.branch_id && v.branch_id !== invoiceBranch) {
        return linkedIds.has(v.id);
      }
      return true;
    });
  }, [openAdvances, metal, row?.payments, row?.branch_id, lockedBranchId]);

  /** Vouchers linked on OTHER payment rows are filtered out per-row below. */
  const advanceOptions = useMemo(
    () =>
      advancePool.map((v) => ({
        value: v.id,
        label: `${v.voucher_no} — ${v.customer_name ?? ""} (${trField("Bal")}: ${formatMoney(v.balance_amount)})`,
        searchKeywords: `${v.voucher_no} ${v.customer_name ?? ""}`,
      })),
    [advancePool],
  );

  /** First open advance whose phone / NRC / name matches this customer. */
  const matchedAdvance = useMemo(() => {
    if (!row || !advancePool.length) return null;
    const phone = normalizePhone(row.customer_phone);
    const nrc = (row.nrc_no ?? "").trim();
    const name = (row.customer_name ?? "").trim().toLowerCase();
    return advancePool.find(
      (v) =>
        (phone && phone.length >= 7 && v.phone === phone) ||
        (nrc && v.nrc_no === nrc) ||
        (name && (v.customer_name ?? "").trim().toLowerCase() === name),
    ) ?? null;
  }, [row, advancePool]);

  const applyAdvance = (
    voucherId: string,
    existingKey?: string,
  ) => {
    const v = (openAdvances ?? []).find((x) => x.id === voucherId);
    if (!v) return;
    // Smart auto-fill: min(available balance, remaining unpaid invoice
    // total); the full balance when no invoice total is set yet.
    const avail =
      advanceAvailFor(v.id, existingKey) ?? Number(v.balance_amount ?? 0);
    const invoiceTotal = Number(d?.totalDueVoucher ?? d?.totalDueCalc ?? 0);
    const collectedElsewhere = (row?.payments ?? [])
      .filter((x) => x.clientKey !== existingKey)
      .reduce((s, x) => s + Number(x.receipt ?? 0) - Number(x.payment ?? 0), 0);
    const remaining =
      invoiceTotal > 0 ? Math.max(0, invoiceTotal - collectedElsewhere) : 0;
    const fill = Math.max(
      0,
      invoiceTotal > 0 ? Math.min(avail, remaining) : avail,
    );
    const patch: Partial<PaymentDraft> = {
      paid_type: "Advance",
      sale_advance_voucher_id: v.id,
      account_id: v.coa_id,
      account_name: ADVANCE_COA_LABEL[v.coa_id] ?? "Sale Advance",
      bank_code: null,
      bank_name: null,
      holder_name: null,
      bank_account: null,
      receipt: fill,
      payment: null,
    };
    if (existingKey) {
      patchPay(existingKey, patch);
    } else {
      setRow((prev) =>
        prev
          ? {
              ...prev,
              payments: [
                ...prev.payments,
                { ...emptyPayment(), ...patch },
              ],
            }
          : prev,
      );
      dirtyRef.current = true;
    }
  };

  /** Receipts this invoice already saved against each advance voucher — added
   *  back to the cap so editing a row doesn't count its own usage twice. */
  const ownAdvanceUsage = useMemo(() => {
    const map = new Map<string, number>();
    for (const p of invoice?.payments ?? []) {
      if (p.paid_type === "Advance" && p.sale_advance_voucher_id) {
        map.set(
          p.sale_advance_voucher_id,
          (map.get(p.sale_advance_voucher_id) ?? 0) + Number(p.receipt ?? 0),
        );
      }
    }
    return map;
  }, [invoice]);

  /** Max receipt an advance row may claim: remaining balance + this invoice's
   *  own already-saved usage on that voucher. */
  const advanceCapFor = (voucherId: string): number | null => {
    const v = (openAdvances ?? []).find((x) => x.id === voucherId);
    const own = ownAdvanceUsage.get(voucherId) ?? 0;
    if (!v && own <= 0) return null;
    return (v?.balance_amount ?? 0) + own;
  };

  /** Balance still open on the advance linked to this payment row (receipt cap). */
  const advanceBalanceFor = (p: PaymentDraft): number | null =>
    p.paid_type === "Advance" && p.sale_advance_voucher_id
      ? advanceCapFor(p.sale_advance_voucher_id)
      : null;

  /** Voucher balance minus what OTHER draft rows already allocate to it. */
  const advanceAvailFor = (
    voucherId: string,
    excludeKey?: string,
  ): number | null => {
    const cap = advanceCapFor(voucherId);
    if (cap === null) return null;
    const others = (row?.payments ?? [])
      .filter(
        (x) =>
          x.clientKey !== excludeKey &&
          x.paid_type === "Advance" &&
          x.sale_advance_voucher_id === voucherId,
      )
      .reduce((s, x) => s + Number(x.receipt ?? 0), 0);
    return Math.max(0, cap - others);
  };

  /** Hard onChange cap for this row's receipt input (null = no cap). */
  const advanceMaxFor = (p: PaymentDraft): number | null =>
    p.paid_type === "Advance" && p.sale_advance_voucher_id
      ? advanceAvailFor(p.sale_advance_voucher_id, p.clientKey)
      : null;

  const advanceOver = (p: PaymentDraft): boolean => {
    const cap = advanceBalanceFor(p);
    return cap !== null && Number(p.receipt ?? 0) > cap + 0.005;
  };

  const save = async () => {
    if (!row) return;

    const errors: Record<string, string> = {};
    if (!row.branch_id) errors.branch_id = trField("Select the branch (ဆိုင်ခွဲအမှတ်)");
    if (!row.invoice_no?.trim()) errors.invoice_no = trField("Enter the voucher number");
    if (!row.invoice_date) errors.invoice_date = trField("Pick the date");
    if (!row.book_type?.trim()) errors.book_type = trField("Enter the book type");
    if (!row.customer_name?.trim())
      errors.customer_name = trField("Enter the customer name (ဝယ်ယူသူအမည်)");
    const phoneStatus = assessPhone(row.customer_phone);
    if (phoneStatus === "empty")
      errors.customer_phone = trField("Enter the phone number (ဖုန်းနံမှတ်)");
    else if (phoneStatus === "invalid")
      errors.customer_phone = trField(
        "Invalid phone number (e.g. 09xxxxxxxxx or +959xxxxxxxxx)",
      );
    else if (phoneStatus === "unusual" && !phoneOverride)
      errors.customer_phone = trField(
        "ဖုန်းနံပါတ်ပုံစံ ထူးဆန်းနေပါသည် — အတည်ပြုပါ",
      );
    if (!row.item_code?.trim()) errors.item_code = trField("Select the item code");
    if (!(row.sale_reason?.normal?.on || row.sale_reason?.promotion?.on))
      errors.sale_reason = trField("Select an အကြောင်းအရာ option");
    if (d == null || d.totalDueVoucher == null || d.totalDueVoucher <= 0)
      errors.total_due = trField("စုစုပေါင်းကျသင့်ငွေ must be greater than zero");

    const hasPayment = row.payments.some(
      (p) =>
        (p.account_id ?? "").trim() !== "" ||
        p.sale_advance_voucher_id != null ||
        Number(p.receipt ?? 0) > 0 ||
        Number(p.payment ?? 0) > 0,
    );
    if (!hasPayment) errors.payments = trField("Fill at least one payment row");

    const bankErr = trField(
      "Bank Code, Bank Name, Holder Name, and Bank Account are required when Paid Type is Bank",
    );
    const advanceTotals = new Map<string, { amount: number; keys: string[] }>();
    let creditTotal = 0;
    for (const p of row.payments) {
      const k = p.clientKey;
      const receipt = Number(p.receipt ?? 0);
      const payment = Number(p.payment ?? 0);
      if (p.paid_type === "Bank") {
        if (!p.bank_code?.trim()) errors[`p.${k}.bank_code`] = bankErr;
        if (!p.bank_name?.trim()) errors[`p.${k}.bank_name`] = bankErr;
        if (!p.holder_name?.trim()) errors[`p.${k}.holder_name`] = bankErr;
        if (!p.bank_account?.trim()) errors[`p.${k}.bank_account`] = bankErr;
      }
      if (p.paid_type === "Advance") {
        if (!p.sale_advance_voucher_id) {
          errors[`p.${k}.voucher`] = trField("Select a Sale Advance Voucher.");
        } else {
          const t = advanceTotals.get(p.sale_advance_voucher_id) ?? { amount: 0, keys: [] };
          t.amount += receipt;
          t.keys.push(k);
          advanceTotals.set(p.sale_advance_voucher_id, t);
        }
        if (receipt <= 0) errors[`p.${k}.receipt`] = trField("Advance rows require Receipt > 0.");
        if (Math.abs(payment) > 0.005)
          errors[`p.${k}.payment`] = trField("Advance rows cannot have a Payment amount.");
      } else if (p.paid_type === "Credit") {
        if (receipt <= 0) errors[`p.${k}.receipt`] = trField("Credit rows require Receipt > 0.");
        if (Math.abs(payment) > 0.005)
          errors[`p.${k}.payment`] = trField("Credit rows cannot have a Payment amount.");
        creditTotal += receipt;
      } else {
        if (!p.account_id?.trim()) errors[`p.${k}.account_id`] = trField("Account ID is required.");
        if (receipt <= 0 && payment <= 0)
          errors[`p.${k}.receipt`] = trField("Receipt or Payment must be greater than zero.");
      }
    }
    for (const [vid, t] of advanceTotals) {
      const cap = advanceCapFor(vid);
      if (cap !== null && t.amount > cap + 0.005) {
        const v = (openAdvances ?? []).find((x) => x.id === vid);
        const msg = `${v?.voucher_no ?? trField("Advance")}: ${trField("Sale Advance receipt exceeds the remaining balance")} (${trField("Available")}: ${formatMoney(cap)})`;
        t.keys.forEach((k) => {
          errors[`p.${k}.voucher`] = msg;
        });
      }
    }
    const grandTotalReceipt = (d?.grandReceipt ?? 0) + creditTotal;
    if (
      d != null &&
      d.totalDueVoucher != null &&
      Math.round(grandTotalReceipt) !== Math.round(d.totalDueVoucher)
    ) {
      errors.settlement = `${trField("Settlement mismatch: Grand Total Receipt")} (${formatMoney(grandTotalReceipt)}) ${trField("must equal စုစုပေါင်းကျသင့်ငွေ Voucher Amount")} (${formatMoney(d.totalDueVoucher)}).`;
    }

    if (Object.keys(errors).length) {
      setVerrs(errors);
      scrollToFirstError(errors);
      return;
    }
    setVerrs({});

    const payload = {
      ...payloadOf(row),
      w_diamond_gold_gram: d?.wDiamondGold ?? null,
      w_total_gram: d?.wTotal ?? null,
      item_value_voucher: d?.itemValueVoucher ?? null,
      tax_voucher: d?.taxVoucher ?? null,
      total_due_voucher: d?.totalDueVoucher ?? null,
      sale_amount: d?.saleAmount ?? null,
      discount_amount: d?.discountAmount ?? null,
      discount_percent: d?.discountPct ?? null,
      grand_receipt: d?.grandReceipt ?? 0,
      grand_payment: d?.grandPayment ?? 0,
      net_receipt_amount: d?.netReceipt ?? 0,
      total_amount: d?.netReceipt ?? d?.saleAmount ?? 0,
    };
    const res = isNew ? await createInvoice(payload) : await updateInvoice(invoiceId!, payload);
    if (res) {
      dirtyRef.current = false;
      onSaved();
      requestClose();
    }
  };

  const wManualRow = (
    label: string,
    gram: number | null | undefined,
    setGram: (v: number | null) => void,
  ) => (
    <ManualWeightRow
      label={label}
      gram={gram}
      editable={editable}
      onGram={setGram}
      gramOf={(k, pe, y) => gramOfForMetal(metal, k, pe, y)}
      formatGram={(gram) => formatGoldGram(gram, metal)}
    />
  );

  const wCalcRow = (label: string, gram: number | null | undefined, highlight = false) => (
    <CalcWeightRow
      label={label}
      gram={gram}
      highlight={highlight}
      formatGram={(gram) => formatGoldGram(gram, metal)}
    />
  );

  const priceRow = (
    label: React.ReactNode,
    calc: number | null | undefined,
    voucher: number | null | undefined,
    onVoucher?: ((v: number | null) => void) | "auto",
    highlight = false,
  ) => {
    const diff = voucher != null && calc != null ? calc - voucher : null;
    return (
      <tr className={cn("border-b border-border/50", highlight && "bg-muted/30 font-medium")}>
        <td className="px-2 py-1.5 text-sm">{label}</td>
        <td className="px-2 py-1.5 text-right text-sm tabular-nums">
          {calc == null ? "—" : calc.toLocaleString("en-US", { maximumFractionDigits: 0 })}
        </td>
        <td className="px-2 py-1">
          {editable && onVoucher && onVoucher !== "auto" ? (
            <DecimalInput
              className={numCls}
              value={voucher ?? null}
              onValue={(v) => onVoucher(v)}
            />
          ) : (
            <div className={cn("px-1 py-1.5 text-right text-sm tabular-nums", onVoucher === "auto" && "bg-muted/30 rounded")}>
              {voucher == null ? "—" : voucher.toLocaleString("en-US", { maximumFractionDigits: 0 })}
            </div>
          )}
        </td>
        <td
          className={cn(
            "px-2 py-1.5 text-right text-sm tabular-nums",
            diff != null && Math.abs(diff) > 0.5 && "text-amber-600 dark:text-amber-400",
          )}
        >
          {diff == null ? "—" : diff.toLocaleString("en-US", { maximumFractionDigits: 0 })}
        </td>
      </tr>
    );
  };

  const groupCard = (title: React.ReactNode, children: React.ReactNode, cls?: string, headerRight?: React.ReactNode) => (
    <section className={cn("rounded-xl border border-border/80 bg-card", cls)}>
      <div className="flex items-center justify-between gap-2 border-b border-border/60 px-4 py-2.5">
        <h3 className="text-sm font-semibold text-foreground">{title}</h3>
        {headerRight}
      </div>
      <div className="p-4">{children}</div>
    </section>
  );

  /** Compact paid-type badge for the read-only payments table. */
  const paidTypeBadge = (paidType: string | null) => {
    const cls =
      paidType === "Cash"
        ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
        : paidType === "Bank"
          ? "border-sky-500/40 bg-sky-500/10 text-sky-600 dark:text-sky-400"
          : paidType === "Advance"
            ? "border-amber-500/40 bg-amber-500/10 text-amber-600 dark:text-amber-400"
            : "border-border/60 bg-muted/40 text-muted-foreground";
    return (
      <span
        className={cn(
          "inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-medium",
          cls,
        )}
      >
        {paidType ?? "—"}
      </span>
    );
  };

  /** Reference / bank-details cell for the read-only payments table. */
  const paymentReference = (p: PaymentDraft) => {
    if (p.paid_type === "Advance") {
      const vid = p.sale_advance_voucher_id;
      if (!vid) return <span className="text-muted-foreground">—</span>;
      const voucherNo =
        p.sale_advance_voucher?.voucher_no ??
        (openAdvances ?? []).find((v) => v.id === vid)?.voucher_no ??
        vid;
      if (!canUseAdvance) {
        return (
          <span className="font-mono text-xs text-amber-700 dark:text-amber-300">
            {voucherNo}
          </span>
        );
      }
      return (
        <button
          type="button"
          onClick={() => setAdvanceReq({ id: vid, mode: "view" })}
          className="inline-flex items-center rounded-md border border-amber-500/40 bg-amber-500/10 px-2 py-0.5 font-mono text-xs font-medium text-amber-700 transition-colors hover:bg-amber-500/20 dark:text-amber-300"
        >
          {voucherNo}
        </button>
      );
    }
    if (p.paid_type === "Bank") {
      const line1 = [p.bank_name, p.bank_code ? `(${p.bank_code})` : null]
        .filter(Boolean)
        .join(" ");
      const line2 = [p.holder_name, p.bank_account].filter(Boolean).join(" · ");
      return (
        <div className="min-w-0">
          <TruncatedText className="text-sm">{line1 || "—"}</TruncatedText>
          {line2 ? (
            <TruncatedText className="font-mono text-[11px] text-muted-foreground">
              {line2}
            </TruncatedText>
          ) : null}
        </div>
      );
    }
    return <span className="text-muted-foreground">—</span>;
  };

  const loadingRow = !isNew && initialLoading && !row;
  const titleCode = row?.invoice_no?.trim() || "…";

  return (
    <div className={cn("fixed inset-0 z-[80]", !rendered && "pointer-events-none hidden")}>
      <div
        className={cn(
          "absolute inset-0 bg-black/45 transition-opacity duration-200",
          visible ? "opacity-100" : "opacity-0",
        )}
        onClick={requestClose}
      />
      <aside
        className={cn(
          "absolute right-0 top-0 flex h-full w-full max-w-5xl flex-col bg-background shadow-2xl transition-transform duration-200 ease-out",
          visible ? "translate-x-0" : "translate-x-full",
        )}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-border/80 px-5 py-4">
          <div>
            <p className="text-xs uppercase tracking-wide text-muted-foreground">
              {`${invoiceMetalLabel(metal)} Sale Invoice`}
            </p>
            <h2 className="text-lg font-semibold text-foreground">
              {isNew
                ? `+ ${trField("New Sale Invoice")}`
                : `${editable ? trField("Edit") : trField("View")} — ${titleCode}`}
            </h2>
          </div>
          <div className="flex items-center gap-2">
            {!editable && row && staffCanEdit ? (
              <Button type="button" variant="outline" size="sm" onClick={() => setMode("edit")}>
                <Pencil className="mr-1.5 h-3.5 w-3.5" />
                {trField("Edit")}
              </Button>
            ) : null}
            <Button type="button" variant="ghost" size="icon" className="h-8 w-8" onClick={requestClose}>
              <X className="h-4 w-4" />
            </Button>
          </div>
        </div>

        {/* Body */}
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-5 py-4">
          {loadingRow ? (
            <div className="flex h-40 items-center justify-center text-muted-foreground">
              <Loader2 className="h-5 w-5 animate-spin" />
            </div>
          ) : row ? (
            <>
              {!isNew ? (
                <StaffEditWindowNotice createdAt={invoice?.created_at} />
              ) : null}
              {/* Group 1 + 2 */}
              <div className="grid gap-4 lg:grid-cols-2">
                {groupCard(
                  trField("ပြေစာ အချက်အလက်များ"),
                  <div className="grid grid-cols-2 gap-3">
                    <Field label={trField("ဆိုင်ခွဲအမှတ်")} required errKey="branch_id" error={verr("branch_id")}>
                      {editable && !isBranchLocked ? (
                        <SearchableSelect
                          triggerClassName={verr("branch_id") ? "border-rose-500" : undefined}
                          value={row.branch_id ?? ""}
                          onChange={(v) => {
                            const next = v || null;
                            if (next && itemBranchRef.current && next !== itemBranchRef.current) {
                              // picked item is stocked at another branch — reset the item group
                              itemBranchRef.current = null;
                              patch({
                                branch_id: next,
                                inventory_id: null,
                                item_code: null,
                                display_label: null,
                                density_prefix: null,
                                gold_price: null,
                                item_gram: null,
                                item_category: null,
                                item_name: null,
                                density: null,
                                production_type: null,
                                goldsmith_date: null,
                                diamond_qty: null,
                                gem_qty: null,
                                diamond_carat: null,
                                gem_carat: null,
                                item_total_gram: null,
                                ready_to_sale_price: null,
                              });
                            } else {
                              patch({ branch_id: next });
                            }
                          }}
                          options={branchOptions}
                          placeholder={trField("Select branch")}
                          searchThreshold={6}
                        />
                      ) : (
                        <ReadOnly
                          value={
                            (branchOptions.find((b) => b.value === row.branch_id)?.label as string) ||
                            lockedBranchLabel ||
                            row.branch_id
                          }
                        />
                      )}
                    </Field>
                    <Field label={trField("ပြေစာအမှတ်")} required errKey="invoice_no" error={verr("invoice_no")}>
                      {editable ? (
                        <Input
                          className={cn(inputCls, verr("invoice_no") && errCls)}
                          value={row.invoice_no ?? ""}
                          onChange={(e) => patch({ invoice_no: e.target.value })}
                        />
                      ) : (
                        <ReadOnly value={row.invoice_no} />
                      )}
                    </Field>
                    <Field label={trField("ရက်စွဲ")} required errKey="invoice_date" error={verr("invoice_date")}>
                      {editable ? (
                        <Input
                          type="date"
                          className={cn(inputCls, verr("invoice_date") && errCls)}
                          value={row.invoice_date ?? ""}
                          onChange={(e) => patch({ invoice_date: e.target.value })}
                        />
                      ) : (
                        <ReadOnly value={row.invoice_date} />
                      )}
                    </Field>
                    <Field label={trField("Online/Offline")}>
                      {editable ? (
                        <SegmentedPillToggle
                          variant="wide"
                          value={row.channel ?? "offline"}
                          onChange={(v) => patch({ channel: v as "online" | "offline" })}
                          options={CHANNEL_OPTIONS.map((o) => ({ value: o.value, label: trField(o.label) }))}
                        />
                      ) : (
                        <ReadOnly value={row.channel} />
                      )}
                    </Field>
                    <Field label={trField("Book Type")} required errKey="book_type" error={verr("book_type")}>
                      {editable ? (
                        <SegmentedPillToggle
                          variant="wide"
                          value={row.book_type}
                          onChange={(v) => patch({ book_type: v })}
                          options={bookTypes.map((o) => ({ value: o.value, label: trField(o.label) }))}
                        />
                      ) : (
                        <ReadOnly value={row.book_type} />
                      )}
                    </Field>
                  </div>,
                )}
                {groupCard(
                  trField("ဖောက်သည်အချက်အလက်များ"),
                  <div className="grid grid-cols-2 gap-3">
                    <Field label={trField("ဝယ်ယူသူအမည်")} required errKey="customer_name" error={verr("customer_name")}>
                      {editable ? (
                        <Input
                          className={cn(inputCls, verr("customer_name") && errCls)}
                          value={row.customer_name ?? ""}
                          onChange={(e) => patch({ customer_name: e.target.value || null })}
                        />
                      ) : (
                        <ReadOnly value={row.customer_name} />
                      )}
                    </Field>
                    <div className="col-span-2 space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <Label className="text-xs text-muted-foreground">{trField("နိုင်ငံသားစိစစ်ရေးကဒ်အမှတ်")}</Label>
                        {editable ? (
                          <SegmentedPillToggle
                            value={nrcMode}
                            onChange={(key) => {
                              setNrcMode(key as "registered" | "other");
                              if (key === "other") {
                                patch({
                                  nrc_no: normalizeBurmeseNrc(row.nrc_no) ?? "",
                                });
                              }
                            }}
                            options={[
                              { value: "registered", label: trField("မှတ်ပုံတင်ရှိ") },
                              { value: "other", label: trField("မရှိ / အခြား") },
                            ]}
                          />
                        ) : null}
                      </div>
                      {editable ? (
                        nrcMode === "registered" ? (
                          <div className="grid grid-cols-[5.5rem_6rem_5.5rem_1fr] gap-1.5">
                            <SearchableSelect
                              value={nrc.state}
                              onChange={(v) => patchNrc({ state: v })}
                              options={nrcStateOptions}
                              placeholder={trField("တိုင်း")}
                              searchThreshold={3}
                            />
                            <SearchableSelect
                              value={nrc.township}
                              onChange={(v) => patchNrc({ township: v })}
                              options={nrcTownshipOptions}
                              placeholder={trField("မြို့နယ်")}
                              searchThreshold={4}
                            />
                            <SearchableSelect
                              value={nrc.citizenship}
                              onChange={(v) => patchNrc({ citizenship: v })}
                              options={nrcCitizenOptions}
                              placeholder={trField("(နိုင်)")}
                              searchThreshold={99}
                            />
                            <Input
                              className={cn(inputCls, "tabular-nums")}
                              inputMode="numeric"
                              placeholder={trField("၁၂၃၄၅၆")}
                              value={nrc.digits}
                              onChange={(e) =>
                                patchNrc({
                                  digits: toMmDigits(
                                    e.target.value.replace(/[^0-9၀-၉]/g, ""),
                                  ).slice(0, 6),
                                })
                              }
                            />
                          </div>
                        ) : (
                          <div className="space-y-1.5">
                            <Input
                              className={inputCls}
                              value={row.nrc_no ?? ""}
                              onChange={(e) =>
                                patch({ nrc_no: e.target.value || null })
                              }
                              placeholder={trField("ဥပမာ - မှတ်ပုံတင်မရှိသေးပါ / Passport / မွေးစာရင်းအမှတ်")}
                            />
                            <div className="flex flex-wrap gap-1">
                              {[trField("မှတ်ပုံတင်မရှိသေးပါ"), "Passport", trField("မွေးစာရင်း")].map(
                                (label) => (
                                  <button
                                    key={label}
                                    type="button"
                                    onClick={() => patch({ nrc_no: label })}
                                    className="rounded-full border border-border/70 px-2 py-0.5 text-[11px] text-muted-foreground transition-colors hover:bg-muted/50 hover:text-foreground"
                                  >
                                    {label}
                                  </button>
                                ),
                              )}
                            </div>
                          </div>
                        )
                      ) : (
                        <ReadOnly
                          value={
                            nrcMode === "registered" &&
                            (nrc.state || nrc.township)
                              ? `${nrc.state}/${nrc.township}(${nrc.citizenship})${nrc.digits}`
                              : row.nrc_no
                          }
                        />
                      )}
                      {(() => {
                        const preview =
                          nrcMode === "registered"
                            ? nrc.state || nrc.township || nrc.citizenship || nrc.digits
                              ? `${nrc.state}${nrc.township ? `/${nrc.township}` : ""}${nrc.citizenship ? `(${nrc.citizenship})` : ""}${nrc.digits}`
                              : null
                            : normalizeBurmeseNrc(row.nrc_no);
                        if (!preview) return null;
                        return (
                          <div className="mt-1.5 flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-100/90 px-3 py-1.5 text-xs dark:border-slate-800 dark:bg-slate-900/80">
                            <span className="text-slate-600 dark:text-slate-400">
                              {trField("သိမ်းဆည်းမည့်ပုံစံ (Saved NRC)")}:{" "}
                            </span>
                            <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">{preview}</span>
                          </div>
                        );
                      })()}
                    </div>
                    <Field label={trField("ဖုန်းနံမှတ်")} required errKey="customer_phone" error={verr("customer_phone")}>
                      {editable ? (
                        <>
                          <Input
                            className={cn(inputCls, verr("customer_phone") && errCls)}
                            value={row.customer_phone ?? ""}
                            onChange={(e) =>
                              patch({
                                customer_phone:
                                  e.target.value.replace(PHONE_CHARS, "") || null,
                              })
                            }
                            onBlur={(e) =>
                              patch({ customer_phone: normalizePhone(e.target.value) })
                            }
                          />
                          <PhoneHelper />
                          {assessPhone(row.customer_phone) === "unusual" ? (
                            <PhoneOverrideCheck
                              checked={phoneOverride}
                              onChange={setPhoneOverride}
                            />
                          ) : null}
                        </>
                      ) : (
                        <ReadOnly value={row.customer_phone} />
                      )}
                    </Field>
                    <Field label={trField("တိုင်း/ပြည်နယ်")}>
                      {editable ? (
                        <SearchableSelect
                          value={row.state_region ?? ""}
                          onChange={(v) => {
                            const townshipValid =
                              !!row.township &&
                              getTownshipsForRegion(v).some(
                                (t) => t.value === row.township,
                              );
                            patch({
                              state_region: v || null,
                              township: townshipValid ? row.township : null,
                            });
                          }}
                          options={regionOptions}
                          placeholder={trField("တိုင်း/ပြည်နယ် ရွေးပါ")}
                          searchPlaceholder={trField("တိုင်း/ပြည်နယ် ရှာပါ (မြန်မာ / English)…")}
                          searchThreshold={6}
                        />
                      ) : (
                        <ReadOnly value={row.state_region} />
                      )}
                    </Field>
                    <Field label={trField("မြို့နယ်")}>
                      {editable ? (
                        <SearchableSelect
                          value={row.township ?? ""}
                          onChange={(v) => patch({ township: v || null })}
                          options={townshipOptions}
                          placeholder={
                            row.state_region
                              ? trField("မြို့နယ် ရွေးပါ")
                              : trField("တိုင်း/ပြည်နယ် အရင်ရွေးပါ")
                          }
                          searchPlaceholder={trField("မြို့နယ် ရှာပါ (မြန်မာ / English)…")}
                          disabled={!row.state_region}
                          searchThreshold={6}
                        />
                      ) : (
                        <ReadOnly value={row.township} />
                      )}
                    </Field>
                    <Field label={trField("လိပ်စာ")}>
                      {editable ? (
                        <Textarea
                          className={inputCls}
                          rows={2}
                          value={row.address ?? ""}
                          onChange={(e) => patch({ address: e.target.value || null })}
                          placeholder={trField("ဥပမာ - အမှတ် (၁၂)၊ ဗညားဒလလမ်း၊ ကျောက်မြောင်းရပ်ကွက်")}
                        />
                      ) : (
                        <ReadOnly value={row.address} />
                      )}
                    </Field>
                  </div>,
                )}
              </div>

              {/* Group 3 — item */}
              {groupCard(
                trField("ပစ္စည်းအချက်အလက်များ"),
                <div className="space-y-3">
                  <div className="max-w-sm">
                    <Field
                      label={trField(metal === "gold-ac" ? "Item" : "Item Code")}
                      required
                      errKey="item_code"
                      error={verr("item_code")}
                    >
                      {editable && !(metal === "gold-ac" && !isNew) ? (
                        <SearchableSelect
                          triggerClassName={verr("item_code") ? "border-rose-500" : undefined}
                          value={row.item_code ?? ""}
                          onChange={onItemCode}
                          options={itemCodeOptions}
                          placeholder={trField(
                            metal === "gold-ac" ? "Select item" : "Select item code",
                          )}
                          searchThreshold={3}
                        />
                      ) : (
                        <ReadOnly
                          value={
                            metal === "gold-ac"
                              ? row.display_label ||
                                goldAcItemLabel({
                                  item_kyat: row.item_kyat,
                                  item_pe: row.item_pe,
                                  item_ywe: row.item_ywe,
                                })
                              : row.item_code
                          }
                        />
                      )}
                    </Field>
                  </div>
                  <div className="grid gap-x-6 gap-y-3 md:grid-cols-2">
                    <div className="space-y-3">
                      <Field label={trField("Item Category")}><ReadOnly value={row.item_category} /></Field>
                      <Field label={trField("Item Name")}><ReadOnly value={row.item_name} /></Field>
                      <Field label={trField("Density")}><ReadOnly value={row.density} /></Field>
                      <Field label={trField("Production Type")}><ReadOnly value={row.production_type} /></Field>
                      <Field label={trField("Goldsmith Date")}><ReadOnly value={row.goldsmith_date} /></Field>
                      {isGoldSaleMetal(metal) ? (
                        <>
                          <Field label={trField("အထည်ချိန်")}>
                            {editable && metal !== "gold-ac" ? (
                              <div className="grid grid-cols-4 gap-1.5">
                                <DecimalInput className={numCls} integer placeholder={trField("ကျပ်")} value={row.item_kyat ?? null} onValue={(v) => patch({ item_kyat: v })} />
                                <DecimalInput className={numCls} integer placeholder={trField("ပဲ")} value={row.item_pe ?? null} onValue={(v) => patch({ item_pe: v })} />
                                <DecimalInput className={numCls} placeholder={trField("ရွေး")} value={row.item_ywe ?? null} onValue={(v) => patch({ item_ywe: v })} />
                                <div className="flex h-9 items-center justify-end rounded-md border border-border/60 bg-muted/30 px-2 text-sm tabular-nums">
                                  {formatGoldGram(d?.itemGram, metal)}
                                </div>
                              </div>
                            ) : (
                              <ReadOnly value={d?.itemGram == null ? null : formatGoldGram(d.itemGram, metal)} />
                            )}
                          </Field>
                          <Field label={trField("အလျော့တွက်")}>
                            {editable ? (
                              <div className="grid grid-cols-4 gap-1.5">
                                <DecimalInput className={numCls} integer placeholder={trField("ကျပ်")} value={row.wastage_kyat ?? null} onValue={(v) => patch({ wastage_kyat: v })} />
                                <DecimalInput className={numCls} integer placeholder={trField("ပဲ")} value={row.wastage_pe ?? null} onValue={(v) => patch({ wastage_pe: v })} />
                                <DecimalInput className={numCls} placeholder={trField("ရွေး")} value={row.wastage_ywe ?? null} onValue={(v) => patch({ wastage_ywe: v })} />
                                <div className="flex h-9 items-center justify-end rounded-md border border-border/60 bg-muted/30 px-2 text-sm tabular-nums">
                                  {formatGoldGram(d?.wastageGram, metal)}
                                </div>
                              </div>
                            ) : (
                              <ReadOnly value={d?.wastageGram == null ? null : formatGoldGram(d.wastageGram, metal)} />
                            )}
                          </Field>
                          <Field label={trField("လက်ခ+အခြား")}>
                            {editable ? (
                              <DecimalInput className={numCls} value={row.fee_other_amount ?? null} onValue={(v) => patch({ fee_other_amount: v })} />
                            ) : (
                              <ReadOnly value={row.fee_other_amount} />
                            )}
                          </Field>
                          <Field label={trField("စုစုပေါင်း ငွေပမာဏ")}>
                            <div className="flex h-9 items-center rounded-md border border-primary/40 bg-primary/10 px-3 text-sm font-semibold text-primary">
                              {formatMoney(d?.itemTotalAmount)}
                            </div>
                          </Field>
                        </>
                      ) : null}
                    </div>
                    <div className="space-y-3">
                      {metal === "diamond" ? (
                        <>
                          <Field label={trField("Diamond Qty")}><ReadOnly value={row.diamond_qty} /></Field>
                          <Field label={trField("Gem Qty")}><ReadOnly value={row.gem_qty} /></Field>
                          <Field label={trField("Diamond Carat")}><ReadOnly value={row.diamond_carat} /></Field>
                          <Field label={trField("Gem Carat")}><ReadOnly value={row.gem_carat} /></Field>
                          <Field label={trField("Total Gram")}><ReadOnly value={row.item_total_gram} /></Field>
                          <Field label={trField("Ready to Sale Price")}>
                            <div className="flex h-9 items-center rounded-md border border-primary/40 bg-primary/10 px-3 text-sm font-semibold text-primary">
                              {formatMoney(row.ready_to_sale_price)}
                            </div>
                          </Field>
                        </>
                      ) : null}
                      {isGoldSaleMetal(metal) ? (
                        <>
                          <Field label={trField("အကြောင်းအရာ")}>
                            {editable ? (
                              <Input className={inputCls} value={row.descriptions ?? ""} onChange={(e) => patch({ descriptions: e.target.value || null })} />
                            ) : (
                              <ReadOnly value={row.descriptions} />
                            )}
                          </Field>
                          <Field label={trField("အထည်ချိန် (Update)")}>
                            {editable ? (
                              <DecimalInput className={numCls} value={row.item_weight_update ?? null} onValue={(v) => patch({ item_weight_update: v })} />
                            ) : (
                              <ReadOnly value={row.item_weight_update} />
                            )}
                          </Field>
                          <Field label={trField("လက္ကားအလျော့")}>
                            {editable ? (
                              <DecimalInput className={numCls} value={row.let_khar_wastage ?? null} onValue={(v) => patch({ let_khar_wastage: v })} />
                            ) : (
                              <ReadOnly value={row.let_khar_wastage} />
                            )}
                          </Field>
                          <Field label={trField("လက်လီအလျော့")}>
                            {editable ? (
                              <DecimalInput className={numCls} value={row.let_lee_wastage ?? null} onValue={(v) => patch({ let_lee_wastage: v })} />
                            ) : (
                              <ReadOnly value={row.let_lee_wastage} />
                            )}
                          </Field>
                          <Field label={trField("လက္ကား လက်ခ")}>
                            {editable ? (
                              <DecimalInput className={numCls} value={row.let_khar_fee ?? null} onValue={(v) => patch({ let_khar_fee: v })} />
                            ) : (
                              <ReadOnly value={row.let_khar_fee} />
                            )}
                          </Field>
                          <Field label={trField("လက်လီ လက်ခ")}>
                            {editable ? (
                              <DecimalInput className={numCls} value={row.let_lee_fee ?? null} onValue={(v) => patch({ let_lee_fee: v })} />
                            ) : (
                              <ReadOnly value={row.let_lee_fee} />
                            )}
                          </Field>
                          <Field label={trField("ကျောတ်တန်ဖိုး")}>
                            {editable ? (
                              <DecimalInput className={numCls} value={row.kyauk_value ?? null} onValue={(v) => patch({ kyauk_value: v })} />
                            ) : (
                              <ReadOnly value={row.kyauk_value} />
                            )}
                          </Field>
                          <Field label={trField("နာရီ ဒိုင်ခွက်ဖိုး")}>
                            {editable ? (
                              <DecimalInput className={numCls} value={row.nari_diamond_value ?? null} onValue={(v) => patch({ nari_diamond_value: v })} />
                            ) : (
                              <ReadOnly value={row.nari_diamond_value} />
                            )}
                          </Field>
                          <Field label={trField("16 ပဲရည်ဈေး")}>
                            {editable ? (
                              <DecimalInput className={numCls} value={row.pe16_price ?? null} onValue={(v) => patch({ pe16_price: v })} />
                            ) : (
                              <ReadOnly value={row.pe16_price} />
                            )}
                          </Field>
                        </>
                      ) : null}
                      {metal === "platinum" ? (
                        <>
                          <Field label={trField("1 Gram Price")}>
                            {editable ? (
                              <DecimalInput className={numCls} value={row.pe1_gram_price ?? null} onValue={(v) => patch({ pe1_gram_price: v })} />
                            ) : (
                              <ReadOnly value={row.pe1_gram_price} />
                            )}
                          </Field>
                          <Field label={trField("Ready to Sale Gram")}>
                            {editable ? (
                              <DecimalInput
                                className={numCls}
                                value={row.ready_to_sale_gram ?? null}
                                onValue={(v) =>
                                  patch({
                                    ready_to_sale_gram: v,
                                    // Keep weight table (ကျပ်/ပဲ/ရွေး/ဂရမ်) in sync with RTS gram.
                                    w_gold_gram: v,
                                  })
                                }
                              />
                            ) : (
                              <ReadOnly value={row.ready_to_sale_gram} />
                            )}
                          </Field>
                          <Field label={trField("Ready to Sale Amount")}>
                            <div className="flex h-9 items-center rounded-md border border-primary/40 bg-primary/10 px-3 text-sm font-semibold text-primary">
                              {formatMoney(d?.readyToSaleAmount)}
                            </div>
                          </Field>
                        </>
                      ) : null}
                    </div>
                  </div>
                </div>,
              )}

              {/* Group 4 — weight + pricing */}
              {groupCard(
                trField("အလေးချိန်နှင့်ဈေးနှုန်းတွက်ချက်မှု"),
                <div className="grid gap-4 lg:grid-cols-5">
                  <div className="lg:col-span-2">
                    <table className="w-full border-collapse">
                      <thead>
                        <tr className="border-b border-border/80 text-left text-xs text-muted-foreground">
                          <th className="px-2 py-1.5 font-medium">{trField("အမျိုးအမည်")}</th>
                          <th className="px-2 py-1.5 text-right font-medium">{trField("ကျပ်")}</th>
                          <th className="px-2 py-1.5 text-right font-medium">{trField("ပဲ")}</th>
                          <th className="px-2 py-1.5 text-right font-medium">{trField("ရွေး")}</th>
                          <th className="px-2 py-1.5 text-right font-medium">{trField("ဂရမ်")}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {wManualRow(trField("စိန်/ကျောတ် အလေးချိန်"), d?.wDiamond ?? null, (v) =>
                          patch({ w_diamond_gram: v }),
                        )}
                        {wManualRow(trField("ရွှေအလေးချိန်"), d?.wGold ?? null, (v) =>
                          patch({ w_gold_gram: v }),
                        )}
                        {wCalcRow(trField("စိန်/ကျောတ်+ရွှေအလေးချိန်"), d?.wDiamondGold ?? null)}
                        {wManualRow(trField("အလျော့တွက် အလေးချိန်"), d?.wDeduction ?? null, (v) =>
                          patch({ w_deduction_gram: v }),
                        )}
                        {wCalcRow(trField("စုစုပေါင်းအလေးချိန်"), d?.wTotal ?? null, true)}
                      </tbody>
                    </table>
                  </div>
                  <div className="lg:col-span-3">
                    <table className="w-full border-collapse">
                      <thead>
                        <tr className="border-b border-border/80 text-left text-xs text-muted-foreground">
                          <th className="px-2 py-1.5 font-medium">{trField("Descriptions")}</th>
                          <th className="px-2 py-1.5 text-right font-medium">{trField("Calculation")}</th>
                          <th className="w-28 px-2 py-1.5 text-right font-medium">{trField("Voucher Amount")}</th>
                          <th className="px-2 py-1.5 text-right font-medium">{trField("Different")}</th>
                        </tr>
                      </thead>
                      <tbody>
                        <tr className="border-b border-border/50">
                          <td className="px-2 py-1.5 text-sm">{trField("ရွှေဈေးနူန်း")}</td>
                          <td className="px-2 py-1.5 text-right text-sm text-muted-foreground">—</td>
                          <td className="px-2 py-1">
                            {editable ? (
                              <DecimalInput
                                className={numCls}
                                value={row.gold_rate ?? null}
                                onValue={(v) => patch({ gold_rate: v })}
                              />
                            ) : (
                              <div className="px-1 py-1.5 text-right text-sm tabular-nums">
                                {formatMoney(row.gold_rate)}
                              </div>
                            )}
                          </td>
                          <td className="px-2 py-1.5 text-right text-sm text-muted-foreground">—</td>
                        </tr>
                        {priceRow(trField("ရွှေဖိုးကျသင့်ငွေ"), d?.goldCostCalc ?? null, row.gold_cost_voucher, (v) =>
                          patch({ gold_cost_voucher: v }),
                        )}
                        <tr className="border-b border-border/50">
                          <td className="px-2 py-1.5 text-sm">{trField("စိန်/ကျောတ်တန်ဖိုး ကျသင့်ငွေ")}</td>
                          <td className="w-28 px-2 py-1">
                            {editable ? (
                              <DecimalInput
                                className={numCls}
                                value={row.diamond_cost_calc ?? null}
                                onValue={(v) => patch({ diamond_cost_calc: v })}
                              />
                            ) : (
                              <div className="px-1 py-1.5 text-right text-sm tabular-nums">
                                {formatMoney(row.diamond_cost_calc)}
                              </div>
                            )}
                          </td>
                          <td className="px-2 py-1">
                            {editable ? (
                              <DecimalInput
                                className={numCls}
                                value={row.diamond_cost_voucher ?? null}
                                onValue={(v) => patch({ diamond_cost_voucher: v })}
                              />
                            ) : (
                              <div className="px-1 py-1.5 text-right text-sm tabular-nums">
                                {formatMoney(row.diamond_cost_voucher)}
                              </div>
                            )}
                          </td>
                          <td className="px-2 py-1.5 text-right text-sm tabular-nums">
                            {row.diamond_cost_voucher != null && d?.diamondCostCalc != null
                              ? (d.diamondCostCalc - row.diamond_cost_voucher).toLocaleString("en-US", { maximumFractionDigits: 0 })
                              : "—"}
                          </td>
                        </tr>
                        {priceRow(trField("ပစ္စည်းတန်ဖိုးကျသင့်ငွေ"), d?.itemValueCalc ?? null, d?.itemValueVoucher ?? null, "auto")}
                        {priceRow(trField("အလျော့တွက်သင့်ငွေ"), d?.deductionCostCalc ?? null, row.deduction_cost_voucher, (v) =>
                          patch({ deduction_cost_voucher: v }),
                        )}
                        <tr className="border-b border-border/50">
                          <td className="px-2 py-1.5 text-sm">{trField("လက်ခသင့်ငွေ")}</td>
                          <td className="w-28 px-2 py-1">
                            {editable ? (
                              <DecimalInput
                                className={numCls}
                                value={row.service_cost_calc ?? null}
                                onValue={(v) => patch({ service_cost_calc: v })}
                              />
                            ) : (
                              <div className="px-1 py-1.5 text-right text-sm tabular-nums">
                                {formatMoney(row.service_cost_calc)}
                              </div>
                            )}
                          </td>
                          <td className="px-2 py-1">
                            {editable ? (
                              <DecimalInput
                                className={numCls}
                                value={row.service_cost_voucher ?? null}
                                onValue={(v) => patch({ service_cost_voucher: v })}
                              />
                            ) : (
                              <div className="px-1 py-1.5 text-right text-sm tabular-nums">
                                {formatMoney(row.service_cost_voucher)}
                              </div>
                            )}
                          </td>
                          <td className="px-2 py-1.5 text-right text-sm tabular-nums">
                            {row.service_cost_voucher != null && d?.serviceCostCalc != null
                              ? (d.serviceCostCalc - row.service_cost_voucher).toLocaleString("en-US", { maximumFractionDigits: 0 })
                              : "—"}
                          </td>
                        </tr>
                        <tr className="border-b border-border/50">
                          <td className="px-2 py-1.5 text-sm">
                            <span className="flex items-center gap-1.5">
                              အခွန်
                              {editable ? (
                                <DecimalInput
                                  className="h-7 w-16 text-right text-xs tabular-nums"
                                  value={row.tax_percent ?? null}
                                  onValue={(v) => patch({ tax_percent: v })}
                                />
                              ) : (
                                <span className="tabular-nums">{row.tax_percent ?? 5}</span>
                              )}
                              %
                            </span>
                          </td>
                          <td className="px-2 py-1.5 text-right text-sm tabular-nums">
                            {d?.taxCalc == null ? "—" : d.taxCalc.toLocaleString("en-US", { maximumFractionDigits: 0 })}
                          </td>
                          <td className="px-2 py-1">
                            <div className="px-1 py-1.5 text-right text-sm tabular-nums bg-muted/30 rounded">
                              {formatMoney(d?.taxVoucher ?? null)}
                            </div>
                          </td>
                          <td className="px-2 py-1.5 text-right text-sm tabular-nums">
                            {d?.taxCalc != null && d?.taxVoucher != null
                              ? (d.taxCalc - d.taxVoucher).toLocaleString("en-US", { maximumFractionDigits: 0 })
                              : "—"}
                          </td>
                        </tr>
                        {priceRow(
                          trField("စုစုပေါင်းကျသင့်ငွေ"),
                          d?.totalDueCalc ?? null,
                          d?.totalDueVoucher ?? null,
                          "auto",
                          true,
                        )}
                      </tbody>
                    </table>
                    {verr("total_due") ? (
                      <p
                        data-vfield="total_due"
                        className="mt-2 text-[10px] font-medium text-rose-600 dark:text-rose-400"
                      >
                        {verr("total_due")}
                      </p>
                    ) : null}
                    <div className="mt-3 grid grid-cols-3 gap-3">
                      <Field label={trField("Sale Amount")}>
                        <ReadOnly value={formatMoney(d?.saleAmount ?? null)} />
                      </Field>
                      <Field label={trField("Discount Amount")}>
                        {editable ? (
                          <DecimalInput
                            className={numCls}
                            value={d?.discountAmount ?? row.discount_amount ?? null}
                            onValue={(v) => {
                              dirtyRef.current = true;
                              setRow((prev) =>
                                prev
                                  ? applyDiscountAmount(prev, d?.itemValueCalc ?? null, v)
                                  : prev,
                              );
                            }}
                          />
                        ) : (
                          <ReadOnly value={formatMoney(d?.discountAmount ?? row.discount_amount)} />
                        )}
                      </Field>
                      <Field label={trField("Discount %")}>
                        {editable ? (
                          <div className="relative">
                            <DecimalInput
                              className={cn(numCls, "pr-7")}
                              value={d?.discountPct ?? row.discount_percent ?? null}
                              onValue={(v) => {
                                dirtyRef.current = true;
                                setRow((prev) =>
                                  prev
                                    ? applyDiscountPercent(prev, d?.itemValueCalc ?? null, v)
                                    : prev,
                                );
                              }}
                            />
                            <span className="pointer-events-none absolute inset-y-0 right-2 flex items-center text-xs text-muted-foreground">
                              %
                            </span>
                          </div>
                        ) : (
                          <ReadOnly
                            value={
                              (d?.discountPct ?? row.discount_percent) == null
                                ? "—"
                                : `${Number(d?.discountPct ?? row.discount_percent).toFixed(2)}%`
                            }
                          />
                        )}
                      </Field>
                    </div>
                  </div>
                </div>,
              )}

              {/* Group 5 */}
              <div className="grid gap-4 lg:grid-cols-2">
                {groupCard(
                  trField("တာဝန်ခံများ"),
                  <div className="grid grid-cols-2 gap-3">
                    {(
                      [
                        ["cashier_name", "Cashier Name"],
                        ["branch_manager_name", "Branch Manager Name"],
                        ["sale_name", "Sale Name"],
                      ] as const
                    ).map(([key, label]) => (
                      <Field key={key} label={label}>
                        {editable ? (
                          <EmployeeSearchSelect
                            value={row[key] as string | null}
                            onChange={(name) => patch({ [key]: name })}
                            {...(key === "sale_name"
                              ? {
                                  // BA ↔ Key Account Sale two-way sync
                                  allowedPositions:
                                    (row.operation_group ?? "Operation Sale") === "Key Account Sale"
                                      ? [BRAND_AMBASSADOR_POSITION]
                                      : undefined,
                                  excludedPositions:
                                    (row.operation_group ?? "Operation Sale") === "Key Account Sale"
                                      ? undefined
                                      : [BRAND_AMBASSADOR_POSITION],
                                  onPick: (emp) =>
                                    patch({
                                      operation_group:
                                        emp.position === BRAND_AMBASSADOR_POSITION
                                          ? "Key Account Sale"
                                          : "Operation Sale",
                                    }),
                                }
                              : {})}
                          />
                        ) : (
                          <ReadOnly value={row[key] as string | null} />
                        )}
                      </Field>
                    ))}
                    <Field label={trField("Operation Group")}>
                      {editable ? (
                        <SegmentedPillToggle
                          variant="wide"
                          value={row.operation_group || "Operation Sale"}
                          onChange={(v) => patch({ operation_group: v })}
                          options={OPERATION_GROUP_OPTIONS.map((o) => ({
                            value: o.value,
                            label: trField(o.label),
                          }))}
                        />
                      ) : (
                        <ReadOnly value={row.operation_group} />
                      )}
                    </Field>
                  </div>,
                )}
                {groupCard(
                  <>{trField("အကြောင်းအရာ")}</>,
                  (() => {
                    const reason = row.sale_reason ?? {};
                    const selected: "normal" | "promotion" | null = reason.normal?.on
                      ? "normal"
                      : reason.promotion?.on
                        ? "promotion"
                        : null;
                    const active = selected ? (reason[selected] ?? null) : null;
                    const patchReason = (partial: Record<string, unknown>) =>
                      selected
                        ? patch({
                            sale_reason: {
                              [selected]: {
                                on: true,
                                exchange_pct: null,
                                sale_pct: null,
                                remark: null,
                                ...(active ?? {}),
                                ...partial,
                              },
                            },
                          })
                        : undefined;
                    const pctInput = (
                      value: number | null | undefined,
                      set: (v: number | null) => void,
                    ) => (
                      <div className="relative">
                        <DecimalInput
                          className={cn(numCls, "pr-6")}
                          disabled={!selected}
                          value={selected ? (value ?? null) : null}
                          onValue={(n) =>
                            set(n == null ? null : Math.min(100, Math.max(0, n)))
                          }
                        />
                        <span className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">
                          %
                        </span>
                      </div>
                    );
                    return (
                      <div className="grid grid-cols-12 items-end gap-3">
                        <div className="col-span-3">
                          <Field label={trField("ပစ္စည်းအလဲ")}>
                            {editable
                              ? pctInput(active?.exchange_pct, (v) => patchReason({ exchange_pct: v }))
                              : (
                                  <ReadOnly
                                    value={active?.exchange_pct != null ? `${active.exchange_pct}%` : "—"}
                                  />
                                )}
                          </Field>
                        </div>
                        <div className="col-span-3">
                          <Field label={trField("ပစ္စည်းအရောင်း")}>
                            {editable
                              ? pctInput(active?.sale_pct, (v) => patchReason({ sale_pct: v }))
                              : (
                                  <ReadOnly
                                    value={active?.sale_pct != null ? `${active.sale_pct}%` : "—"}
                                  />
                                )}
                          </Field>
                        </div>
                        <div className="col-span-6">
                          <Field label={trField("မှတ်ချက်")}>
                            {editable ? (
                              <Input
                                className={inputCls}
                                disabled={!selected}
                                value={selected ? (active?.remark ?? "") : ""}
                                onChange={(e) => patchReason({ remark: e.target.value || null })}
                              />
                            ) : (
                              <ReadOnly value={active?.remark} />
                            )}
                          </Field>
                        </div>
                        {verr("sale_reason") ? (
                          <p
                            data-vfield="sale_reason"
                            className="col-span-12 text-[10px] font-medium text-rose-600 dark:text-rose-400"
                          >
                            {verr("sale_reason")}
                          </p>
                        ) : null}
                      </div>
                    );
                  })(),
                  undefined,
                  (() => {
                    const reason = row.sale_reason ?? {};
                    const selected: "normal" | "promotion" | null = reason.normal?.on
                      ? "normal"
                      : reason.promotion?.on
                        ? "promotion"
                        : null;
                    const active = selected ? (reason[selected] ?? null) : null;
                    return (
                      <SegmentedPillToggle
                        value={selected}
                        disabled={!editable}
                        onChange={(key) => {
                          if (key === selected) return;
                          // carry typed values over to the newly selected option
                          patch({
                            sale_reason: {
                              [key]: {
                                on: true,
                                exchange_pct: active?.exchange_pct ?? null,
                                sale_pct: active?.sale_pct ?? null,
                                remark: active?.remark ?? null,
                              },
                            },
                          });
                        }}
                        options={REASON_ROWS.map((r) => ({ value: r.key, label: trField(r.label) }))}
                      />
                    );
                  })(),
                )}
              </div>

              {/* Group 6 — payments */}
              {groupCard(
                <>
                  {trField("ငွေပေးချေမှု အချက်အလက်များ")} <span className="text-destructive">*</span>
                </>,
                <div className="space-y-2">
                  {verr("settlement") ? (
                    <p
                      data-vfield="settlement"
                      className="rounded-md border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-600 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-400"
                    >
                      {verr("settlement")}
                    </p>
                  ) : null}
                  {verr("payments") ? (
                    <p
                      data-vfield="payments"
                      className="rounded-md border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-600 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-400"
                    >
                      {verr("payments")}
                    </p>
                  ) : null}
                  {editable && matchedAdvance &&
                  !row.payments.some(
                    (p) => p.sale_advance_voucher_id === matchedAdvance.id,
                  ) ? (
                    <div className="flex flex-wrap items-center gap-2 rounded-md border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs">
                      <span className="text-amber-700 dark:text-amber-300">
                        {trField("Open Sale Advance found")}:{" "}
                        <span className="font-mono font-semibold">
                          {matchedAdvance.voucher_no}
                        </span>{" "}
                        ({trField("Available Balance")}:{" "}
                        {formatMoney(matchedAdvance.balance_amount)})
                      </span>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="h-7 border-amber-500/50 text-amber-700 dark:text-amber-300"
                        onClick={() => applyAdvance(matchedAdvance.id)}
                      >
                        {trField("Apply Advance")}
                      </Button>
                    </div>
                  ) : null}
                  {editable ? row.payments.map((p) => (
                    <div
                      key={p.clientKey}
                      className="relative rounded-md border border-border/60 bg-card/30 p-2 pr-9"
                    >
                      {editable ? (
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="absolute right-1.5 top-1.5 h-7 w-7 text-muted-foreground hover:text-destructive"
                          onClick={() =>
                            setRow((prev) =>
                              prev
                                ? {
                                    ...prev,
                                    payments: prev.payments.filter(
                                      (x) => x.clientKey !== p.clientKey,
                                    ),
                                  }
                                : prev,
                            )
                          }
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      ) : null}
                      <div className="grid grid-cols-12 gap-3">
                        {p.paid_type === "Advance" ? (
                          <div
                            className="col-span-12 rounded-md border border-amber-500/40 bg-amber-500/5 p-2"
                            data-vfield={`p.${p.clientKey}.voucher`}
                          >
                            <div className="mb-0.5 flex items-center justify-between gap-2">
                              <span className="text-[10px] text-muted-foreground">
                                {trField("Sale Advance Voucher")}
                              </span>
                            </div>
                            {editable ? (
                              <SearchableSelect
                                triggerClassName={verr(`p.${p.clientKey}.voucher`) ? "border-rose-500" : undefined}
                                value={p.sale_advance_voucher_id ?? ""}
                                onChange={(v) => v && applyAdvance(v, p.clientKey)}
                                options={advanceOptions.filter(
                                  (o) =>
                                    o.value === p.sale_advance_voucher_id ||
                                    !row.payments.some(
                                      (x) =>
                                        x.clientKey !== p.clientKey &&
                                        x.sale_advance_voucher_id === o.value,
                                    ),
                                )}
                                placeholder={trField("Search open advance (voucher / customer)…")}
                                searchThreshold={0}
                              />
                            ) : (
                              <div className="px-1.5 py-1.5 font-mono text-sm">
                                {p.sale_advance_voucher_id
                                  ? (p.sale_advance_voucher?.voucher_no ??
                                    (openAdvances ?? []).find(
                                      (v) => v.id === p.sale_advance_voucher_id,
                                    )?.voucher_no ??
                                    p.sale_advance_voucher_id)
                                  : "—"}
                              </div>
                            )}
                            {verr(`p.${p.clientKey}.voucher`) ? (
                              <p className="mt-1 text-[10px] font-medium text-rose-600 dark:text-rose-400">
                                {verr(`p.${p.clientKey}.voucher`)}
                              </p>
                            ) : null}
                          </div>
                        ) : null}
                        <PayCell
                          label={trField("Account ID")}
                          span="col-span-12 sm:col-span-3"
                          errKey={`p.${p.clientKey}.account_id`}
                          error={verr(`p.${p.clientKey}.account_id`)}
                          title={
                            coaOptions.find((o) => o.value === p.account_id)?.label ??
                            p.account_id
                          }
                        >
                          {editable && p.paid_type !== "Advance" && p.paid_type !== "Credit" ? (
                            <SearchableSelect
                              triggerClassName={verr(`p.${p.clientKey}.account_id`) ? "border-rose-500" : undefined}
                              value={p.account_id ?? ""}
                              onChange={(v) => onCoaSelect(p.clientKey, v)}
                              options={coaOptions}
                              placeholder="—"
                              searchThreshold={4}
                            />
                          ) : (
                            <div className="px-1.5 py-1.5 text-sm">{p.account_id ?? "—"}</div>
                          )}
                        </PayCell>
                        <PayCell label={trField("Account Name")} span="col-span-12 sm:col-span-5">
                          <TruncatedText className="px-1.5 py-1.5 text-sm">{p.account_name ?? "—"}</TruncatedText>
                        </PayCell>
                        <PayCell label={trField("Paid Type")} span="col-span-12 sm:col-span-4">
                          {editable ? (
                            <div
                              className="grid w-full rounded-lg border border-slate-200 bg-slate-100/60 p-0.5 dark:border-slate-800 dark:bg-slate-950/60"
                              style={{
                                gridTemplateColumns: `repeat(${canUseAdvance ? 4 : 3}, minmax(0, 1fr))`,
                              }}
                            >
                              {(canUseAdvance
                                ? PAID_TYPE_OPTIONS
                                : PAID_TYPE_OPTIONS.filter((o) => o.value !== "Advance")
                              ).map((o) => (
                                <button
                                  key={o.value}
                                  type="button"
                                  onClick={() =>
                                    patchPay(p.clientKey, {
                                      paid_type: o.value,
                                      // Advance redemption / Credit balance is an
                                      // inflow-side amount — never a payment.
                                      ...(o.value === "Advance" || o.value === "Credit"
                                        ? { receipt: p.receipt || p.payment || null, payment: null }
                                        : {}),
                                      ...(o.value === "Bank"
                                        ? {}
                                        : {
                                            bank_code: null,
                                            bank_name: null,
                                            holder_name: null,
                                            bank_account: null,
                                          }),
                                      ...(o.value === "Credit"
                                        ? { account_id: null, account_name: null }
                                        : {}),
                                      ...(o.value === "Advance"
                                        ? {}
                                        : { sale_advance_voucher_id: null }),
                                    })
                                  }
                                  className={cn(
                                    "w-full whitespace-nowrap rounded-md px-2 py-1.5 text-center text-xs font-medium transition-colors",
                                    p.paid_type === o.value
                                      ? "bg-primary/15 text-primary"
                                      : "text-muted-foreground hover:bg-muted/50",
                                  )}
                                >
                                  {trField(o.label)}
                                </button>
                              ))}
                            </div>
                          ) : (
                            <div className="px-1.5 py-1.5 text-sm">{p.paid_type ?? "—"}</div>
                          )}
                        </PayCell>
                        {p.paid_type === "Bank" ? (
                          <>
                            <PayCell
                              label={trField("Bank Code")}
                              span="col-span-12 sm:col-span-3"
                              errKey={`p.${p.clientKey}.bank_code`}
                              error={verr(`p.${p.clientKey}.bank_code`)}
                              title={
                                bankOptions.find((o) => o.value === p.bank_code)?.label ??
                                p.bank_code
                              }
                            >
                              {editable ? (
                                <SearchableSelect
                                  triggerClassName={verr(`p.${p.clientKey}.bank_code`) ? "border-rose-500" : undefined}
                                  value={p.bank_code ?? ""}
                                  onChange={(v) => onBankSelect(p.clientKey, v)}
                                  options={bankOptions}
                                  placeholder="—"
                                  searchThreshold={4}
                                />
                              ) : (
                                <div className="px-1.5 py-1.5 text-sm">{p.bank_code ?? "—"}</div>
                              )}
                            </PayCell>
                            <PayCell
                              label={trField("Bank Name")}
                              span="col-span-12 sm:col-span-3"
                              errKey={`p.${p.clientKey}.bank_name`}
                              error={verr(`p.${p.clientKey}.bank_name`)}
                            >
                              <TruncatedText className="px-1.5 py-1.5 text-sm">{p.bank_name ?? "—"}</TruncatedText>
                            </PayCell>
                            <PayCell
                              label={trField("Holder Name")}
                              span="col-span-12 sm:col-span-3"
                              errKey={`p.${p.clientKey}.holder_name`}
                              error={verr(`p.${p.clientKey}.holder_name`)}
                            >
                              {editable ? (
                                <Input
                                  className={cn(inputCls, verr(`p.${p.clientKey}.holder_name`) && errCls)}
                                  value={p.holder_name ?? ""}
                                  onChange={(e) =>
                                    patchPay(p.clientKey, { holder_name: e.target.value || null })
                                  }
                                />
                              ) : (
                                <TruncatedText className="px-1.5 py-1.5 text-sm">{p.holder_name ?? "—"}</TruncatedText>
                              )}
                            </PayCell>
                            <PayCell
                              label={trField("Bank Account")}
                              span="col-span-12 sm:col-span-3"
                              errKey={`p.${p.clientKey}.bank_account`}
                              error={verr(`p.${p.clientKey}.bank_account`)}
                            >
                              {editable ? (
                                <Input
                                  className={cn(inputCls, verr(`p.${p.clientKey}.bank_account`) && errCls)}
                                  value={p.bank_account ?? ""}
                                  onChange={(e) =>
                                    patchPay(p.clientKey, { bank_account: e.target.value || null })
                                  }
                                />
                              ) : (
                                <TruncatedText className="px-1.5 py-1.5 text-sm">{p.bank_account ?? "—"}</TruncatedText>
                              )}
                            </PayCell>
                          </>
                        ) : null}
                        <PayCell
                          label={trField("Receipt")}
                          span="col-span-6 sm:col-span-3"
                          errKey={`p.${p.clientKey}.receipt`}
                          error={verr(`p.${p.clientKey}.receipt`)}
                        >
                          {editable ? (
                            <>
                              <Input
                                className={cn(
                                  numCls,
                                  (advanceOver(p) || verr(`p.${p.clientKey}.receipt`)) &&
                                    "border-rose-500 text-rose-600 focus-visible:ring-rose-500/40 dark:text-rose-400",
                                )}
                                inputMode="decimal"
                                {...amountInputProps(
                                  p.clientKey,
                                  "receipt",
                                  p.receipt,
                                  advanceMaxFor(p),
                                )}
                              />
                              {advanceMaxFor(p) !== null ? (
                                <div className="mt-0.5 flex items-center justify-between gap-2 text-[10px]">
                                  <span
                                    className={cn(
                                      advanceOver(p)
                                        ? "font-semibold text-rose-600 dark:text-rose-400"
                                        : "text-amber-600 dark:text-amber-400",
                                    )}
                                  >
                                    {trField("Available")}: {formatMoney(advanceMaxFor(p))}
                                  </span>
                                  {advanceOver(p) ? (
                                    <button
                                      type="button"
                                      className="rounded border border-rose-500/50 px-1.5 py-0.5 font-semibold uppercase tracking-wide text-rose-700 transition-colors hover:bg-rose-500/10 dark:text-rose-300"
                                      onClick={() =>
                                        patchPay(p.clientKey, {
                                          receipt: advanceMaxFor(p),
                                        })
                                      }
                                    >
                                      {trField("Max")}
                                    </button>
                                  ) : null}
                                </div>
                              ) : null}
                              {capFlash?.key === p.clientKey &&
                              capFlash.field === "receipt" ? (
                                <div className="mt-0.5 text-right text-[10px] font-medium text-rose-600 dark:text-rose-400">
                                  {trField("Capped at available balance")}:{" "}
                                  {formatMoney(capFlash.max)}
                                </div>
                              ) : null}
                            </>
                          ) : (
                            <div className="px-1.5 py-1.5 text-right text-sm tabular-nums">
                              {formatMoney(p.receipt)}
                            </div>
                          )}
                        </PayCell>
                        <PayCell
                          label={trField("Payment")}
                          span="col-span-6 sm:col-span-3"
                          errKey={`p.${p.clientKey}.payment`}
                          error={verr(`p.${p.clientKey}.payment`)}
                        >
                          {editable ? (
                            <Input
                              className={cn(numCls, verr(`p.${p.clientKey}.payment`) && errCls)}
                              inputMode="decimal"
                              disabled={p.paid_type === "Advance"}
                              title={
                                p.paid_type === "Advance"
                                  ? trField("Advance redemption is a receipt, not a payment")
                                  : undefined
                              }
                              {...amountInputProps(p.clientKey, "payment", p.payment)}
                            />
                          ) : (
                            <div className="px-1.5 py-1.5 text-right text-sm tabular-nums">
                              {formatMoney(p.payment)}
                            </div>
                          )}
                        </PayCell>
                        <PayCell label={trField("Remark")} span="col-span-12 sm:col-span-6">
                          {editable ? (
                            <Input
                              className={inputCls}
                              value={p.remark ?? ""}
                              onChange={(e) =>
                                patchPay(p.clientKey, { remark: e.target.value || null })
                              }
                            />
                          ) : (
                            <TruncatedText className="px-1.5 py-1.5 text-sm">{p.remark ?? "—"}</TruncatedText>
                          )}
                        </PayCell>
                      </div>
                    </div>
                  )) : (
                    <div className="overflow-hidden rounded-md border border-border/60">
                      <table className="w-full text-sm">
                        <thead>
                          <tr className="border-b border-border/60 bg-muted/30 text-left text-[11px] uppercase tracking-wide text-muted-foreground">
                            <th className="w-8 px-2 py-1.5">#</th>
                            <th className="px-2 py-1.5">{trField("Account")}</th>
                            <th className="px-2 py-1.5">{trField("Paid Type")}</th>
                            <th className="px-2 py-1.5">{trField("Reference / Bank Details")}</th>
                            <th className="px-2 py-1.5 text-right">{trField("Receipt")}</th>
                            <th className="px-2 py-1.5 text-right">{trField("Payment")}</th>
                            <th className="px-2 py-1.5">{trField("Remark")}</th>
                          </tr>
                        </thead>
                        <tbody>
                          {row.payments.length === 0 ? (
                            <tr>
                              <td colSpan={7} className="px-2 py-3 text-center text-muted-foreground">
                                —
                              </td>
                            </tr>
                          ) : null}
                          {row.payments.map((p, i) => {
                            const receiptAmt = Number(p.receipt ?? 0);
                            const paymentAmt = Number(p.payment ?? 0);
                            return (
                              <tr
                                key={p.clientKey}
                                className="border-b border-border/40 last:border-0"
                              >
                                <td className="px-2 py-1.5 text-muted-foreground">{i + 1}</td>
                                <td className="max-w-[190px] px-2 py-1.5">
                                  <TruncatedText>
                                    {[p.account_id, p.account_name].filter(Boolean).join(" — ") || "—"}
                                  </TruncatedText>
                                </td>
                                <td className="px-2 py-1.5">{paidTypeBadge(p.paid_type)}</td>
                                <td className="px-2 py-1.5">{paymentReference(p)}</td>
                                <td
                                  className={cn(
                                    "px-2 py-1.5 text-right tabular-nums",
                                    receiptAmt > 0 && "text-emerald-600 dark:text-emerald-400",
                                  )}
                                >
                                  {receiptAmt !== 0 ? formatMoney(receiptAmt) : "—"}
                                </td>
                                <td
                                  className={cn(
                                    "px-2 py-1.5 text-right tabular-nums",
                                    paymentAmt > 0 && "text-rose-600 dark:text-rose-400",
                                  )}
                                >
                                  {paymentAmt !== 0 ? formatMoney(paymentAmt) : "—"}
                                </td>
                                <td className="max-w-[170px] px-2 py-1.5">
                                  <TruncatedText>{p.remark ?? "—"}</TruncatedText>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                        <tfoot>
                          <tr className="border-t border-border/60 bg-muted/30 font-medium">
                            <td colSpan={4} className="px-2 py-1.5">
                              {trField("Grand Total")}
                            </td>
                            <td className="px-2 py-1.5 text-right tabular-nums text-emerald-600 dark:text-emerald-400">
                              {formatMoney(payTotals.receipt)}
                            </td>
                            <td className="px-2 py-1.5 text-right tabular-nums text-rose-600 dark:text-rose-400">
                              {formatMoney(payTotals.payment)}
                            </td>
                            <td className="px-2 py-1.5" />
                          </tr>
                          <tr className="border-t border-border/40">
                            <td
                              colSpan={7}
                              className="px-2 pb-0.5 pt-1.5 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground"
                            >
                              {trField("Settlement Breakdown")}
                            </td>
                          </tr>
                          <tr>
                            <td colSpan={4} className="px-2 py-1 pl-4 text-muted-foreground">
                              {trField("Sale Advance Applied")}
                            </td>
                            <td className="px-2 py-1 text-right tabular-nums text-amber-600 dark:text-amber-400">
                              {formatMoney(payTotals.advance)}
                            </td>
                            <td />
                            <td />
                          </tr>
                          <tr>
                            <td colSpan={4} className="px-2 py-1 pl-4 text-muted-foreground">
                              {trField("New Cash / Bank Paid")}
                            </td>
                            <td className="px-2 py-1 text-right tabular-nums text-emerald-600 dark:text-emerald-400">
                              {formatMoney(payTotals.newPaid)}
                            </td>
                            <td />
                            <td />
                          </tr>
                          {payTotals.credit > 0 ? (
                            <tr>
                              <td colSpan={4} className="px-2 py-1 pl-4 text-muted-foreground">
                                {trField("Credit Sale (AR)")}
                              </td>
                              <td className="px-2 py-1 text-right tabular-nums text-rose-600 dark:text-rose-400">
                                {formatMoney(payTotals.credit)}
                              </td>
                              <td />
                              <td />
                            </tr>
                          ) : null}
                          <tr>
                            <td colSpan={4} className="px-2 py-1 pl-4 font-medium">
                              {trField("Net Receipt Amount")}
                            </td>
                            <td
                              className={cn(
                                "px-2 py-1 text-right tabular-nums font-semibold",
                                payTotals.receipt - payTotals.payment < 0 && "text-destructive",
                              )}
                            >
                              {formatMoney(payTotals.receipt - payTotals.payment)}
                            </td>
                            <td />
                            <td />
                          </tr>
                        </tfoot>
                      </table>
                    </div>
                  )}
                  {editable ? (
                    <div className="flex flex-wrap gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() =>
                          setRow((prev) =>
                            prev ? { ...prev, payments: [...prev.payments, emptyPayment()] } : prev,
                          )
                        }
                      >
                        <Plus className="mr-1.5 h-3.5 w-3.5" />
                        {trField("Add payment row")}
                      </Button>
                      {canUseAdvance ? (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="border-amber-500/50 text-amber-700 dark:text-amber-300"
                        onClick={() =>
                          setRow((prev) =>
                            prev
                              ? {
                                  ...prev,
                                  payments: [
                                    ...prev.payments,
                                    { ...emptyPayment(), paid_type: "Advance" },
                                  ],
                                }
                              : prev,
                          )
                        }
                      >
                        <Plus className="mr-1.5 h-3.5 w-3.5" />
                        {trField("Use Sale Advance")}
                      </Button>
                      ) : null}
                    </div>
                  ) : null}
                </div>,
              )}
            </>
          ) : null}
        </div>

        {/* Sticky footer */}
        <div className="shrink-0 border-t border-border/80 bg-card/60 px-5 py-3.5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-4 text-sm">
              <div>
                <span className="text-xs text-muted-foreground">{trField("Grand Total Receipt")}</span>
                <div className="font-semibold tabular-nums text-emerald-600 dark:text-emerald-400">
                  {formatMoney(d?.grandReceipt ?? 0)}
                </div>
              </div>
              <div>
                <span className="text-xs text-muted-foreground">{trField("Grand Total Payment")}</span>
                <div className="font-semibold tabular-nums text-rose-600 dark:text-rose-400">
                  {formatMoney(d?.grandPayment ?? 0)}
                </div>
              </div>
              <div>
                <span className="text-xs text-muted-foreground">{trField("Net Receipt Amount")}</span>
                <div
                  className={cn(
                    "font-semibold tabular-nums",
                    (d?.netReceipt ?? 0) < 0 && "text-destructive",
                  )}
                >
                  {formatMoney(d?.netReceipt ?? 0)}
                </div>
              </div>
              {(row?.payments ?? []).some((p) => p.paid_type === "Advance") ? (
                <>
                  <div className="border-l border-border/60 pl-4">
                    <span className="text-xs text-muted-foreground">{trField("Advance Used")}</span>
                    <div className="font-semibold tabular-nums text-amber-600 dark:text-amber-400">
                      {formatMoney(
                        (row?.payments ?? [])
                          .filter((p) => p.paid_type === "Advance")
                          .reduce((s, p) => s + (p.receipt ?? 0), 0),
                      )}
                    </div>
                  </div>
                  <div>
                    <span className="text-xs text-muted-foreground">{trField("Paid Today (Cash/Bank)")}</span>
                    <div className="font-semibold tabular-nums">
                      {formatMoney(
                        (row?.payments ?? [])
                          .filter((p) => p.paid_type !== "Advance")
                          .reduce((s, p) => s + (p.receipt ?? 0), 0),
                      )}
                    </div>
                  </div>
                </>
              ) : null}
            </div>
            <div className="flex items-center gap-2">
              <Button type="button" variant="outline" onClick={requestClose}>
                {editable ? trField("Cancel") : trField("Close")}
              </Button>
              {editable ? (
                <Button
                  type="button"
                  onClick={save}
                  disabled={saving || loadingRow || !staffCanEdit}
                >
                  {saving ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : null}
                  {trField("Save Sale Invoice")}
                </Button>
              ) : null}
            </div>
          </div>
        </div>
      </aside>
      <ConfirmDialog
        open={confirmDiscard}
        title={trField("Discard unsaved changes?")}
        description={trField("You have unsaved changes. Closing now will discard all entered information.")}
        confirmText={trField("Discard Changes")}
        cancelText={trField("Keep Editing")}
        variant="warning"
        onConfirm={() => {
          setConfirmDiscard(false);
          dirtyRef.current = false;
          setVisible(false);
        }}
        onCancel={() => setConfirmDiscard(false)}
      />
      <SaleAdvanceVoucherDrawer
        request={advanceReq}
        onClose={() => setAdvanceReq(null)}
        onSaved={() => setAdvanceReq(null)}
      />
    </div>
  );
}
