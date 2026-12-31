"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  lookupFaSrRepairItem,
  previewFaSrRepairNo,
  useFaSrBranches,
  useFaSrItemCategories,
  useFaSrItemGroups,
  useFaSrRepairItemCodes,
  useFaSrRepairMutations,
  useFaSrRepairs,
} from "@/modules/fa-sr/hooks";
import type {
  FaSrRepair,
  FaSrRepairFinishedPayload,
  FaSrRepairInput,
  FaSrRepairJewellery,
} from "@/modules/fa-sr/types";
import {
  FINISHED_TITLES,
  REPAIR_METALS,
  chargeLabel,
  emptyFinished,
  emptyRegister,
  finishedFromRepair,
  formatNum,
  gramOf,
  kyatTotal,
  registerFromRepair,
  round2,
  wastageLabel,
  withFinishedFormulas,
} from "@/modules/fa-sr/components/repair-model";
import { EmployeeSearchSelect } from "@/modules/fa-sr/components/employee-search-select";
import { RepairNumberInput } from "@/modules/fa-sr/components/repair-number-input";
import { repairFinishedDocument, repairRegisterDocument } from "@/modules/fa-sr/components/repair-print";
import { DeleteConfirmDialog } from "@/components/delete-confirm-dialog";
import { FilterBar, FilterField } from "@/components/layout/filter-bar";
import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { DatePicker } from "@/components/ui/date-picker";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { SearchableSelect } from "@/components/ui/searchable-select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useInventoryBranchScope } from "@/modules/fa-sr/use-inventory-branch-scope";
import { cn } from "@/lib/utils";
import { CheckCircle2, Loader2, Pencil, Plus, Printer, Trash2, Wrench, X } from "lucide-react";
import { toast } from "sonner";

function isMetal(value: string | null): value is FaSrRepairJewellery {
  return value === "diamond" || value === "platinum" || value === "gold";
}

function masterNameOptions(rows: Array<{ name: string }> | null | undefined, current: string) {
  const names = (rows ?? []).map((row) => row.name).filter(Boolean);
  const options = names.map((name) => ({ value: name, label: name, searchKeywords: name }));
  if (current && !names.includes(current)) {
    options.unshift({ value: current, label: current, searchKeywords: current });
  }
  return options;
}

export function RepairWorkbench() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const metalParam = searchParams.get("metal");
  const metal: FaSrRepairJewellery = isMetal(metalParam) ? metalParam : "diamond";
  const stage = searchParams.get("stage") === "finished" ? "finished" : "register";
  const { lockedBranchId, isBranchLocked } = useInventoryBranchScope();
  const [search, setSearch] = useState("");
  const [branchId, setBranchId] = useState("");
  const [editor, setEditor] = useState<{ mode: "register" | "finished"; row: FaSrRepair | null } | null>(null);
  const [pendingDelete, setPendingDelete] = useState<FaSrRepair | null>(null);
  const [printHtml, setPrintHtml] = useState<string | null>(null);
  const printFrame = useRef<HTMLIFrameElement>(null);

  useEffect(() => {
    if (isBranchLocked && lockedBranchId) setBranchId(lockedBranchId);
  }, [isBranchLocked, lockedBranchId]);

  const setParam = (key: string, value: string) => {
    const qs = new URLSearchParams(searchParams.toString());
    qs.set(key, value);
    router.replace(`${pathname}?${qs.toString()}`, { scroll: false });
  };

  const { data, loading, refetch } = useFaSrRepairs({
    jewellery_type: metal,
    status: stage === "finished" ? "finished" : undefined,
    branch_id: branchId || undefined,
    search: search || undefined,
  });
  const { data: openRows, refetch: refetchOpen } = useFaSrRepairs({
    jewellery_type: metal,
    status: "registered",
    branch_id: branchId || undefined,
  });
  const rows = data ?? [];
  const { data: branches } = useFaSrBranches();
  const mutations = useFaSrRepairMutations();
  const defaultBranchId = lockedBranchId || branchId;

  return (
    <div className="space-y-4">
      <PageHeader
        title="Repair Stock"
        subtitle="Register items sent for repair, then record the finished charges."
        actions={
          <Button onClick={() => setEditor({ mode: stage === "finished" ? "finished" : "register", row: null })}>
            <Plus className="mr-1 h-4 w-4" />
            {stage === "finished" ? "Finish Repair" : "New Repair"}
          </Button>
        }
      />

      <div className="flex flex-wrap gap-2">
        {REPAIR_METALS.map((tab) => (
          <button
            key={tab.key}
            type="button"
            onClick={() => {
              setEditor(null);
              setParam("metal", tab.key);
            }}
            className={cn(
              "rounded-full border px-4 py-1.5 text-sm",
              metal === tab.key ? "border-primary bg-primary/10 text-primary" : "border-border text-muted-foreground",
            )}
          >
            {tab.label}
          </button>
        ))}
      </div>
      <div className="flex flex-wrap gap-2">
        {[
          { key: "register", label: "Repair Register" },
          { key: "finished", label: "Repair Finished" },
        ].map((tab) => (
          <button
            key={tab.key}
            type="button"
            onClick={() => {
              setEditor(null);
              setParam("stage", tab.key);
            }}
            className={cn(
              "rounded-md border px-3 py-1.5 text-sm",
              stage === tab.key ? "border-primary bg-primary text-primary-foreground" : "border-border",
            )}
          >
            {tab.label}
          </button>
        ))}
      </div>

      <FilterBar>
        <FilterField label="Search">
          <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Repair no / item / voucher" />
        </FilterField>
        <FilterField label="Branch">
          <NativeSelect
            className="h-9"
            value={branchId}
            disabled={isBranchLocked}
            onChange={(e) => setBranchId(e.target.value)}
          >
            <option value="">All branches</option>
            {(branches ?? []).map((branch) => (
              <option key={branch.id} value={branch.id}>
                {branch.mtl_shop_no || branch.name}
              </option>
            ))}
          </NativeSelect>
        </FilterField>
      </FilterBar>

      <div className="overflow-auto rounded-md border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Repair No</TableHead>
              <TableHead>Date</TableHead>
              <TableHead>Type</TableHead>
              <TableHead>Item Code</TableHead>
              <TableHead>SR Voucher</TableHead>
              <TableHead>Branch</TableHead>
              <TableHead>Status</TableHead>
              {stage === "finished" ? <TableHead>Charges</TableHead> : <TableHead>Due Date</TableHead>}
              <TableHead className="text-right">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {loading ? (
              <TableRow>
                <TableCell colSpan={9} className="py-8 text-center text-muted-foreground">
                  <Loader2 className="mx-auto h-5 w-5 animate-spin" />
                </TableCell>
              </TableRow>
            ) : rows.length === 0 ? (
              <TableRow>
                <TableCell colSpan={9} className="py-8 text-center text-muted-foreground">
                  No repair records yet.
                </TableCell>
              </TableRow>
            ) : (
              rows.map((row) => (
                <TableRow key={row.id}>
                  <TableCell className="font-medium">{row.repair_no}</TableCell>
                  <TableCell>{stage === "finished" ? row.finished_date : row.repair_date}</TableCell>
                  <TableCell className="capitalize">{row.repair_type}</TableCell>
                  <TableCell>{row.item_code || "—"}</TableCell>
                  <TableCell>{row.sr_voucher_no || "—"}</TableCell>
                  <TableCell>{row.branch_label || "—"}</TableCell>
                  <TableCell className="capitalize">{row.status}</TableCell>
                  <TableCell>{stage === "finished" ? formatNum(row.total_charges) || "—" : row.due_date || "—"}</TableCell>
                  <TableCell className="text-right">
                    <div className="flex justify-end gap-1">
                      <Button size="icon" variant="ghost" title="Print register" onClick={() => setPrintHtml(repairRegisterDocument(row))}>
                        <Printer className="h-4 w-4" />
                      </Button>
                      {row.status === "finished" ? (
                        <Button size="icon" variant="ghost" title="Print finished" onClick={() => setPrintHtml(repairFinishedDocument(row))}>
                          <Printer className="h-4 w-4" />
                        </Button>
                      ) : null}
                      {row.status !== "finished" ? (
                        <Button size="icon" variant="ghost" onClick={() => setEditor({ mode: "register", row })}>
                          <Pencil className="h-4 w-4" />
                        </Button>
                      ) : null}
                      {stage === "finished" || row.status === "registered" ? (
                        <Button size="icon" variant="ghost" onClick={() => setEditor({ mode: "finished", row })}>
                          {row.status === "finished" ? <Pencil className="h-4 w-4" /> : <CheckCircle2 className="h-4 w-4" />}
                        </Button>
                      ) : null}
                      <Button size="icon" variant="ghost" onClick={() => setPendingDelete(row)}>
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>

      {editor ? (
        <RepairEditor
          key={`${metal}-${editor.mode}-${editor.row?.id ?? "new"}`}
          metal={metal}
          mode={editor.mode}
          row={editor.row}
          openRepairs={openRows ?? []}
          defaultBranchId={defaultBranchId}
          lockedBranchId={lockedBranchId}
          branches={branches ?? []}
          saving={mutations.loading}
          onClose={() => setEditor(null)}
          onSaved={async () => {
            setEditor(null);
            await Promise.all([refetch(), refetchOpen()]);
          }}
          mutations={mutations}
        />
      ) : null}

      {printHtml ? (
        <div className="fixed inset-0 z-50 flex items-start justify-center overflow-auto bg-black/40 p-4">
          <div className="my-6 w-full max-w-4xl rounded-lg border bg-background p-4 shadow-lg">
            <div className="mb-3 flex items-center justify-between gap-3">
              <div className="text-lg font-semibold">Print preview</div>
              <div className="flex gap-2">
                <Button
                  onClick={() => {
                    printFrame.current?.contentWindow?.focus();
                    printFrame.current?.contentWindow?.print();
                  }}
                >
                  Print
                </Button>
                <Button variant="ghost" onClick={() => setPrintHtml(null)}>Close</Button>
              </div>
            </div>
            <iframe ref={printFrame} title="Repair print preview" className="h-[70vh] w-full rounded border bg-white" srcDoc={printHtml} />
          </div>
        </div>
      ) : null}

      <DeleteConfirmDialog
        open={!!pendingDelete}
        title="Delete repair?"
        description={pendingDelete ? `${pendingDelete.repair_no} will be deleted.` : ""}
        onOpenChange={(open) => {
          if (!open) setPendingDelete(null);
        }}
        onConfirm={async () => {
          if (!pendingDelete) return;
          const deleted = await mutations.deleteRepair(pendingDelete.id);
          if (deleted === null) return;
          setPendingDelete(null);
          await Promise.all([refetch(), refetchOpen()]);
        }}
      />
    </div>
  );
}

function RepairEditor({
  metal,
  mode,
  row,
  openRepairs,
  defaultBranchId,
  lockedBranchId,
  branches,
  saving,
  onClose,
  onSaved,
  mutations,
}: {
  metal: FaSrRepairJewellery;
  mode: "register" | "finished";
  row: FaSrRepair | null;
  openRepairs: FaSrRepair[];
  defaultBranchId: string;
  lockedBranchId: string | null;
  branches: Array<{ id: string; name: string; mtl_shop_no?: string | null }>;
  saving: boolean;
  onClose: () => void;
  onSaved: () => Promise<void>;
  mutations: ReturnType<typeof useFaSrRepairMutations>;
}) {
  const [form, setForm] = useState<FaSrRepairInput>(() =>
    row && mode === "register" ? registerFromRepair(row) : emptyRegister(metal, defaultBranchId),
  );
  const [repairNo, setRepairNo] = useState(row?.repair_no ?? "");
  const [finishedDate, setFinishedDate] = useState(row?.finished_date || new Date().toISOString().slice(0, 10));
  const [finished, setFinished] = useState<FaSrRepairFinishedPayload>(() =>
    row ? finishedFromRepair(row) : emptyFinished(metal),
  );
  const [selectedId, setSelectedId] = useState(row?.id ?? "");
  const selected = openRepairs.find((item) => item.id === selectedId) ?? (row?.status === "finished" ? row : null);
  const finishedView = withFinishedFormulas(selected?.jewellery_type ?? metal, finished);
  const finishedMetal = selected?.jewellery_type ?? metal;
  const shopLocked = form.repair_type === "shop";
  const { data: itemCodes } = useFaSrRepairItemCodes(form.jewellery_type, form.branch_id, shopLocked && mode === "register");
  const { data: itemGroups } = useFaSrItemGroups();
  const { data: itemCategories } = useFaSrItemCategories();
  const itemGroupOptions = useMemo(
    () => masterNameOptions(itemGroups, form.item_group?.trim() ?? ""),
    [form.item_group, itemGroups],
  );
  const itemCategoryOptions = useMemo(
    () => masterNameOptions(itemCategories, form.item_category?.trim() ?? ""),
    [form.item_category, itemCategories],
  );
  const itemCodeOptions = useMemo(() => {
    const selected = form.item_code?.trim() ?? "";
    const codes = itemCodes ?? [];
    const options = codes.map((item) => ({
      value: item.item_code,
      label: item.item_code,
      searchKeywords: [item.item_code, item.item_name, item.item_group, item.item_category].filter(Boolean).join(" "),
    }));
    // Keep the saved code visible while editing a register whose item has since left stock.
    if (row && selected && !options.some((option) => option.value === selected)) {
      options.unshift({ value: selected, label: selected, searchKeywords: selected });
    }
    return options;
  }, [form.item_code, itemCodes, row]);

  useEffect(() => {
    if (mode !== "register" || row) return;
    void previewFaSrRepairNo(form.jewellery_type, form.branch_id, form.repair_date).then((no) => setRepairNo(no ?? ""));
  }, [form.branch_id, form.jewellery_type, form.repair_date, mode, row]);

  const setField = <K extends keyof FaSrRepairInput>(key: K, value: FaSrRepairInput[K]) => {
    setForm((prev) => {
      const next = { ...prev, [key]: value };
      if (next.jewellery_type === "gold" && (key === "kyat" || key === "pe" || key === "ywe")) {
        next.gram = gramOf(next.kyat, next.pe, next.ywe);
      }
      return next;
    });
  };

  const clearShopItem = () => {
    setForm((prev) => ({
      ...prev,
      inventory_id: null,
      item_code: "",
      item_group: "",
      item_category: "",
      diamond_qty: null,
      gem_qty: null,
      diamond_carat: null,
      gem_carat: null,
      total_gram: null,
      ready_to_sale_price: null,
      ready_to_sale_gram: null,
      kyat: null,
      pe: null,
      ywe: null,
      gram: null,
    }));
  };

  const lookup = async (itemCode = form.item_code ?? "", branchId = form.branch_id) => {
    if (form.repair_type !== "shop") return;
    const code = itemCode.trim();
    if (!code) {
      clearShopItem();
      return;
    }
    const found = await lookupFaSrRepairItem(form.jewellery_type, code, branchId);
    if (!found.item) {
      toast.error(found.message || "Item code is not in stock");
      clearShopItem();
      return;
    }
    const item = found.item;
    setForm((prev) => ({
      ...prev,
      ...item,
      item_code: item.item_code,
      diamond_qty: round2(item.diamond_qty),
      gem_qty: round2(item.gem_qty),
      diamond_carat: round2(item.diamond_carat),
      gem_carat: round2(item.gem_carat),
      total_gram: item.total_gram ?? null,
      ready_to_sale_price: round2(item.ready_to_sale_price),
      ready_to_sale_gram: item.ready_to_sale_gram ?? null,
      kyat: item.kyat ?? null,
      pe: item.pe ?? null,
      ywe: item.ywe ?? null,
      gram: item.gram ?? null,
    }));
  };

  const saveRegister = async () => {
    if (!form.branch_id) {
      toast.error("Select a branch");
      return;
    }
    if (form.repair_type === "shop") {
      const code = form.item_code?.trim() ?? "";
      const inStock = (itemCodes ?? []).some((item) => item.item_code === code);
      const unchanged = !!row && row.item_code === code;
      if (!code || (!inStock && !unchanged)) {
        toast.error("Select an item code that is in stock");
        return;
      }
    }
    const payload = {
      ...form,
      due_date: form.due_date || null,
      diamond_qty: round2(form.diamond_qty),
      gem_qty: round2(form.gem_qty),
      diamond_carat: round2(form.diamond_carat),
      gem_carat: round2(form.gem_carat),
      total_gram: form.total_gram ?? null,
      ready_to_sale_price: round2(form.ready_to_sale_price),
      ready_to_sale_gram: form.ready_to_sale_gram ?? null,
      kyat: form.kyat ?? null,
      pe: form.pe ?? null,
      ywe: form.ywe ?? null,
      gram: form.jewellery_type === "gold" ? gramOf(form.kyat, form.pe, form.ywe) : form.gram ?? null,
    };
    const saved = row ? await mutations.updateRepair(row.id, payload) : await mutations.createRepair(payload);
    if (!saved) return;
    await onSaved();
  };

  const saveFinished = async () => {
    const target = selected ?? row;
    if (!target) {
      toast.error("Select the SR voucher from the repair register");
      return;
    }
    const saved = await mutations.finishRepair(target.id, finishedDate, withFinishedFormulas(target.jewellery_type, finished));
    if (!saved) return;
    await onSaved();
  };

  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const t = requestAnimationFrame(() => setVisible(true));
    return () => cancelAnimationFrame(t);
  }, []);

  const requestClose = () => {
    setVisible(false);
    window.setTimeout(onClose, 200);
  };

  return (
    <div className="fixed inset-0 z-[80]">
      <div
        className={cn(
          "absolute inset-0 bg-black/45 transition-opacity duration-200",
          visible ? "opacity-100" : "opacity-0",
        )}
        onClick={requestClose}
      />
      <aside
        className={cn(
          "absolute right-0 top-0 flex h-full w-full flex-col bg-background shadow-2xl transition-transform duration-200 ease-out",
          mode === "finished" ? "max-w-6xl" : "max-w-5xl",
          visible ? "translate-x-0" : "translate-x-full",
        )}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-border/80 px-5 py-4">
          <div>
            <p className="text-xs uppercase tracking-wide text-muted-foreground">
              {mode === "finished" ? "Repair Finished" : "Repair Register"}
            </p>
            <h2 className="flex items-center gap-2 text-lg font-semibold text-foreground">
              <Wrench className="h-4 w-4" />
              {mode === "finished" ? FINISHED_TITLES[metal] : REPAIR_METALS.find((m) => m.key === metal)?.title}
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              {mode === "finished"
                ? "Choose the SR voucher from the repair register. Saving the finished weight updates the related stock item."
                : "Shop repairs pick an item code that is in stock at the branch. Customer repairs are entered by hand."}
            </p>
          </div>
          <Button type="button" variant="ghost" size="icon" className="h-8 w-8" onClick={requestClose}>
            <X className="h-4 w-4" />
          </Button>
        </div>

        {/* Body */}
        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
        {mode === "register" ? (
          <div className="space-y-3">
            <div className="grid gap-4 md:grid-cols-4">
              <Field label="Repair Type">
                <NativeSelect
                  className="h-9"
                  value={form.repair_type}
                  onChange={(e) => {
                    const repairType = e.target.value as FaSrRepairInput["repair_type"];
                    if (repairType === "shop") clearShopItem();
                    setField("repair_type", repairType);
                  }}
                >
                  <option value="shop">Shop</option>
                  <option value="customer">Customer</option>
                </NativeSelect>
              </Field>
              <Field label="Branch">
                <NativeSelect
                  className="h-9"
                  value={form.branch_id}
                  disabled={!!lockedBranchId || !!row}
                  onChange={(e) => {
                    const branchId = e.target.value;
                    setField("branch_id", branchId);
                    if (form.repair_type === "shop") clearShopItem();
                  }}
                >
                  <option value="">Select branch</option>
                  {branches.map((branch) => (
                    <option key={branch.id} value={branch.id}>{branch.mtl_shop_no || branch.name}</option>
                  ))}
                </NativeSelect>
              </Field>
              <Field label="Repair No">
                <Input value={repairNo} readOnly />
              </Field>
              <Field label="Date">
                <DatePicker value={form.repair_date} onChange={(value) => setField("repair_date", value)} />
              </Field>
            </div>
            <div className="grid gap-4 md:grid-cols-4">
              <Field label="Item Code">
                {shopLocked ? (
                  <SearchableSelect
                    value={form.item_code ?? ""}
                    disabled={!form.branch_id}
                    placeholder={form.branch_id ? "Select in-stock item code…" : "Select branch first"}
                    searchPlaceholder="Search item code / name…"
                    options={itemCodeOptions}
                    triggerClassName="h-9"
                    onChange={(code) => void lookup(code, form.branch_id)}
                  />
                ) : (
                  <Input
                    value={form.item_code ?? ""}
                    onChange={(e) => setField("item_code", e.target.value)}
                  />
                )}
              </Field>
              <Field label="Item Group">
                {shopLocked ? (
                  <Input value={form.item_group ?? ""} readOnly />
                ) : (
                  <SearchableSelect
                    value={form.item_group ?? ""}
                    placeholder="Select item group…"
                    searchPlaceholder="Search item group…"
                    options={itemGroupOptions}
                    triggerClassName="h-9"
                    onChange={(value) => setField("item_group", value)}
                  />
                )}
              </Field>
              <Field label="Item Category">
                {shopLocked ? (
                  <Input value={form.item_category ?? ""} readOnly />
                ) : (
                  <SearchableSelect
                    value={form.item_category ?? ""}
                    placeholder="Select item category…"
                    searchPlaceholder="Search item category…"
                    options={itemCategoryOptions}
                    triggerClassName="h-9"
                    onChange={(value) => setField("item_category", value)}
                  />
                )}
              </Field>
              {metal === "diamond" ? (
                <>
                  <NumField label="Diamond Qty" value={form.diamond_qty} readOnly={shopLocked} onChange={(v) => setField("diamond_qty", v)} />
                  <NumField label="Gem Qty" value={form.gem_qty} readOnly={shopLocked} onChange={(v) => setField("gem_qty", v)} />
                  <NumField label="Diamond Carat" value={form.diamond_carat} readOnly={shopLocked} onChange={(v) => setField("diamond_carat", v)} />
                  <NumField label="Gem Carat" value={form.gem_carat} readOnly={shopLocked} onChange={(v) => setField("gem_carat", v)} />
                  <NumField label="Total Gram" exact value={form.total_gram} readOnly={shopLocked} onChange={(v) => setField("total_gram", v)} />
                  <NumField label="Ready to Sale Price" value={form.ready_to_sale_price} readOnly={shopLocked} onChange={(v) => setField("ready_to_sale_price", v)} />
                </>
              ) : null}
              {metal === "platinum" ? (
                <NumField label="Ready to Sale Gram" exact value={form.ready_to_sale_gram} readOnly={shopLocked} onChange={(v) => setField("ready_to_sale_gram", v)} />
              ) : null}
              {metal === "gold" ? (
                <>
                  <NumField label="ကျပ်" exact value={form.kyat} readOnly={shopLocked} onChange={(v) => setField("kyat", v)} />
                  <NumField label="ပဲ" exact value={form.pe} readOnly={shopLocked} onChange={(v) => setField("pe", v)} />
                  <NumField label="ရွေး" exact value={form.ywe} readOnly={shopLocked} onChange={(v) => setField("ywe", v)} />
                  <NumField label="ဂရမ်" exact value={form.gram} readOnly onChange={() => undefined} />
                  <NumField label="Ready to Sale Gram" exact value={form.ready_to_sale_gram} readOnly={shopLocked} onChange={(v) => setField("ready_to_sale_gram", v)} />
                </>
              ) : null}
            </div>
            <div className="grid gap-4 md:grid-cols-2">
              <Field label="SR Voucher No"><Input value={form.sr_voucher_no ?? ""} onChange={(e) => setField("sr_voucher_no", e.target.value)} /></Field>
              <Field label="Due Date"><DatePicker value={form.due_date ?? ""} onChange={(value) => setField("due_date", value)} /></Field>
              <Field label="ပြင်ဆင်လိုသည့် အကြောင်းအရာ"><Input value={form.repair_reason ?? ""} onChange={(e) => setField("repair_reason", e.target.value)} /></Field>
              <Field label="အရောင်းအမည်">
                <EmployeeSearchSelect
                  value={form.seller_name}
                  placeholder="Search employee code or name…"
                  onChange={(name) => setField("seller_name", name ?? "")}
                />
              </Field>
              <Field label="မန်နေဂျာအမည်">
                <EmployeeSearchSelect
                  value={form.manager_name}
                  placeholder="Search employee code or name…"
                  onChange={(name) => setField("manager_name", name ?? "")}
                />
              </Field>
              <Field label="စာရင်းဌာနသိရှိကြောင်း">
                <EmployeeSearchSelect
                  value={form.accounts_ack}
                  placeholder="Search employee code or name…"
                  onChange={(name) => setField("accounts_ack", name ?? "")}
                />
              </Field>
            </div>
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={requestClose}>Cancel</Button>
              <Button disabled={saving} onClick={() => void saveRegister()}>{saving ? "Saving..." : "Save Register"}</Button>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="grid gap-4 md:grid-cols-3">
              <Field label="SR Voucher No">
                <NativeSelect
                  className="h-9"
                  value={selectedId}
                  disabled={row?.status === "finished"}
                  onChange={(e) => {
                    const id = e.target.value;
                    setSelectedId(id);
                    const found = openRepairs.find((item) => item.id === id);
                    if (found) setFinished(finishedFromRepair(found));
                  }}
                >
                  <option value="">Select SR voucher</option>
                  {(row?.status === "finished" ? [row] : openRepairs).map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.sr_voucher_no?.trim() || "No voucher"}
                    </option>
                  ))}
                </NativeSelect>
              </Field>
              <Field label="Repair No"><Input value={selected?.repair_no ?? row?.repair_no ?? ""} readOnly /></Field>
              <Field label="Repair Finished Date"><DatePicker value={finishedDate} onChange={setFinishedDate} /></Field>
            </div>
            <FinishedTable metal={finishedMetal} value={finishedView} onChange={setFinished} />
          </div>
        )}
        </div>

        {mode === "finished" ? (
          <div className="flex items-center justify-between gap-3 border-t border-border/80 px-5 py-3">
            <div>
              <p className="text-xs uppercase tracking-wide text-muted-foreground">Total Amount</p>
              <p className="text-lg font-semibold tabular-nums">{formatNum(finishedView.total_charges ?? 0) || "0"}</p>
            </div>
            <div className="flex gap-2">
              <Button variant="outline" onClick={requestClose}>Cancel</Button>
              <Button disabled={saving} onClick={() => void saveFinished()}>{saving ? "Saving..." : "Save Finished"}</Button>
            </div>
          </div>
        ) : null}
      </aside>
    </div>
  );
}

function amountLocked(
  gold: boolean,
  line: FaSrRepairFinishedPayload["charges"][number],
): boolean {
  if (line.formula) return true;
  if (gold) return kyatTotal(line.kyat, line.pe, line.ywe) != null && line.gold_price != null;
  return line.gram != null && line.gram_price != null;
}

function FinishedTable({
  metal,
  value,
  onChange,
}: {
  metal: FaSrRepairJewellery;
  value: FaSrRepairFinishedPayload;
  onChange: (value: FaSrRepairFinishedPayload) => void;
}) {
  const gold = metal === "gold";
  const updateCharge = (index: number, patch: Partial<FaSrRepairFinishedPayload["charges"][number]>) => {
    const charges = value.charges.map((line, i) => (i === index ? { ...line, ...patch } : line));
    onChange(withFinishedFormulas(metal, { ...value, charges }));
  };

  return (
    <div className="space-y-3">
      <Table containerClassName="max-h-none overflow-visible" className="[&_td]:py-2">
        <TableHeader>
          <TableRow>
            <TableHead>Charges Title</TableHead>
            <TableHead className="min-w-36">Gram</TableHead>
            {gold ? (
              <>
                <TableHead className="min-w-28">K</TableHead>
                <TableHead className="min-w-28">P</TableHead>
                <TableHead className="min-w-28">Y</TableHead>
                <TableHead className="min-w-36">Gold Price</TableHead>
              </>
            ) : (
              <TableHead className="min-w-36">1 Gram Price</TableHead>
            )}
            <TableHead className="min-w-40">Amount</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {value.charges.map((line, index) => (
            <TableRow key={line.key}>
              <TableCell>{chargeLabel(metal, line.key)}</TableCell>
              <TableCell>
                {gold ? formatNum(line.gram) : (
                  <RepairNumberInput className="h-9" exact value={line.gram} onChange={(gram) => updateCharge(index, { gram })} />
                )}
              </TableCell>
              {gold ? (
                <>
                  <TableCell><RepairNumberInput className="h-9" exact value={line.kyat} onChange={(kyat) => updateCharge(index, { kyat })} /></TableCell>
                  <TableCell><RepairNumberInput className="h-9" exact value={line.pe} onChange={(pe) => updateCharge(index, { pe })} /></TableCell>
                  <TableCell><RepairNumberInput className="h-9" exact value={line.ywe} onChange={(ywe) => updateCharge(index, { ywe })} /></TableCell>
                  <TableCell><RepairNumberInput className="h-9" value={line.gold_price} onChange={(gold_price) => updateCharge(index, { gold_price })} /></TableCell>
                </>
              ) : (
                <TableCell><RepairNumberInput className="h-9" value={line.gram_price} onChange={(gram_price) => updateCharge(index, { gram_price })} /></TableCell>
              )}
              <TableCell>
                {amountLocked(gold, line) ? (
                  <span className="block text-right tabular-nums">{formatNum(line.amount)}</span>
                ) : (
                  <RepairNumberInput className="h-9" value={line.amount} onChange={(amount) => updateCharge(index, { amount })} />
                )}
              </TableCell>
            </TableRow>
          ))}
          <TableRow>
            <TableCell className="font-semibold">စုစုပေါင်း ကုန်ကျစရိတ်</TableCell>
            <TableCell colSpan={gold ? 5 : 2} />
            <TableCell className="whitespace-nowrap text-right font-semibold tabular-nums">{formatNum(value.total_charges ?? 0) || "0"}</TableCell>
          </TableRow>
        </TableBody>
      </Table>

      <div className={gold ? "" : "grid gap-3 lg:grid-cols-2"}>
      {!gold ? (
        <Table containerClassName="max-h-none overflow-visible" className="[&_td]:py-2">
          <TableHeader>
            <TableRow><TableHead>အလျော့</TableHead><TableHead className="min-w-36">Gram</TableHead></TableRow>
          </TableHeader>
          <TableBody>
            {value.wastage.map((line, index) => (
              <TableRow key={line.key}>
                <TableCell>{wastageLabel(line.key)}</TableCell>
                <TableCell>
                  <RepairNumberInput
                    className="h-9"
                    exact
                    value={line.gram}
                    onChange={(gram) => {
                      const wastage = value.wastage.map((item, i) => i === index ? { ...item, gram } : item);
                      onChange(withFinishedFormulas(metal, { ...value, wastage }));
                    }}
                  />
                </TableCell>
              </TableRow>
            ))}
            <TableRow>
              <TableCell className="font-semibold">စုစုပေါင်းအလျော့</TableCell>
              <TableCell className="font-semibold">{formatNum(value.total_wastage)}</TableCell>
            </TableRow>
          </TableBody>
        </Table>
      ) : null}

      <Table containerClassName="max-h-none overflow-visible" className="[&_td]:py-2">
        <TableHeader>
          <TableRow>
            <TableHead>ဖြတ်စပစ္စည်းစာရင်း</TableHead>
            <TableHead className="min-w-32">Gram</TableHead>
            <TableHead className="min-w-28">K</TableHead>
            <TableHead className="min-w-28">P</TableHead>
            <TableHead className="min-w-28">Y</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {value.scrap.map((line, index) => (
            <TableRow key={index}>
              <TableCell>
                <Input
                  className="h-9"
                  value={line.label ?? ""}
                  onChange={(e) => {
                    const scrap = value.scrap.map((item, i) => i === index ? { ...item, label: e.target.value } : item);
                    onChange({ ...value, scrap });
                  }}
                />
              </TableCell>
              {(["gram", "kyat", "pe", "ywe"] as const).map((field) => (
                <TableCell key={field}>
                  {field === "gram" ? formatNum(line.gram) : (
                    <RepairNumberInput
                      className="h-9"
                      exact
                      value={line[field]}
                      onChange={(next) => {
                        const scrap = value.scrap.map((item, i) => i === index ? { ...item, [field]: next } : item);
                        onChange(withFinishedFormulas(metal, { ...value, scrap }));
                      }}
                    />
                  )}
                </TableCell>
              ))}
            </TableRow>
          ))}
        </TableBody>
      </Table>
      </div>
    </div>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-2">
      <Label className="leading-5">{label}</Label>
      {children}
    </div>
  );
}

function NumField({
  label,
  value,
  readOnly,
  exact,
  onChange,
}: {
  label: string;
  value: number | null | undefined;
  readOnly?: boolean;
  exact?: boolean;
  onChange: (value: number | null) => void;
}) {
  return (
    <Field label={label}>
      <RepairNumberInput value={value} readOnly={readOnly} exact={exact} onChange={onChange} />
    </Field>
  );
}
