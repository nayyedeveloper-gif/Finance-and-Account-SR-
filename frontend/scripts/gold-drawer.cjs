// Convert gold inventory View/Edit dialogs -> shared slide-over drawer shell.
const fs = require("fs");
const path = require("path");
const file = path.join(__dirname, "..", "src", "modules", "fa-sr", "components", "gold-inventory-workbench.tsx");
let src = fs.readFileSync(file, "utf8");
let count = 0;
function swap(from, to, label) {
  if (!src.includes(from)) { console.log("WARN  " + label); return; }
  src = src.replace(from, () => to);
  count++;
  console.log("ok    " + label);
}

// 1. X icon in lucide import
swap(
  'Pencil, Plus, ShoppingBag, Trash2 } from "lucide-react";',
  'Pencil, Plus, ShoppingBag, Trash2, X } from "lucide-react";',
  "lucide +X"
);

// 2. Shared drawer components after the INVENTORY_DIALOG consts
const SHARED = `const INVENTORY_DIALOG_FOOTER = "m-0 shrink-0 px-5 py-4 sm:px-6 [&_button]:h-11 [&_button]:min-w-24";

function UnitDecimalInput({
  unit,
  className,
  ...props
}: React.ComponentProps<typeof DecimalInput> & { unit: string }) {
  return (
    <div className="relative">
      <DecimalInput
        {...props}
        className={cn("pr-9 text-right tabular-nums", className)}
      />
      <span className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
        {unit}
      </span>
    </div>
  );
}

/** Card shell shared by the inventory drawer sections. */
function DrawerCard({
  title,
  className,
  titleClassName,
  children,
}: {
  title: string;
  className?: string;
  titleClassName?: string;
  children: ReactNode;
}) {
  return (
    <div className={cn("rounded-xl border border-border/70 bg-card p-4", className)}>
      <p className={cn("mb-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground", titleClassName)}>
        {trField(title)}
      </p>
      {children}
    </div>
  );
}

/** Full-height slide-over drawer shell (matches the diamond drawer). */
function InventoryDrawer({
  open,
  onClose,
  kicker,
  title,
  actions,
  children,
  footer,
}: {
  open: boolean;
  onClose: () => void;
  kicker: string;
  title: string;
  actions?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;
  return (
    <div className="fixed inset-0 z-[80]">
      <div
        className="absolute inset-0 bg-black/45 animate-in fade-in duration-200"
        onClick={onClose}
      />
      <aside className="absolute right-0 top-0 flex h-full w-full max-w-3xl flex-col bg-background shadow-2xl animate-in slide-in-from-right duration-200">
        <div className="flex shrink-0 items-start justify-between gap-3 border-b border-border/80 px-5 py-4">
          <div>
            <p className="text-xs uppercase tracking-wide text-muted-foreground">{kicker}</p>
            <h2 className="text-lg font-semibold text-foreground">{title}</h2>
          </div>
          <div className="flex items-center gap-2">
            {actions}
            <Button type="button" variant="ghost" size="icon" className="h-8 w-8" onClick={onClose}>
              <X className="h-4 w-4" />
            </Button>
          </div>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">{children}</div>
        {footer ? (
          <div className="flex shrink-0 items-center justify-end gap-2 border-t border-border/80 px-5 py-3 [&_button]:h-9">
            {footer}
          </div>
        ) : null}
      </aside>
    </div>
  );
}

/** Shaded read-only cell inside the gold က/ပ/ရွေး weight grids. */
function ShadedCell({
  value,
  strong = false,
}: {
  value: number | null | undefined;
  strong?: boolean;
}) {
  return (
    <div
      className={cn(
        "flex h-9 items-center justify-end rounded-md border border-slate-200 bg-slate-100 px-2.5 text-sm tabular-nums dark:border-slate-700 dark:bg-slate-800/60",
        strong ? "font-semibold text-foreground" : "text-muted-foreground",
      )}
    >
      {formatNum(value) || "—"}
    </div>
  );
}

function FieldLabel({`;
swap(
  'const INVENTORY_DIALOG_FOOTER = "m-0 shrink-0 px-5 py-4 sm:px-6 [&_button]:h-11 [&_button]:min-w-24";\n\nfunction FieldLabel({',
  SHARED,
  "insert shared components"
);

// 3. View Dialog -> view drawer
const viewStart = src.indexOf("      <Dialog open={!!viewRow}");
const editStart = src.indexOf("      <Dialog\n        open={!!editRow}");
if (viewStart === -1 || editStart === -1 || editStart <= viewStart) {
  console.log("WARN  view/edit dialog bounds not found", viewStart, editStart);
} else {
  src = src.slice(0, viewStart) + `      <InventoryDrawer
        open={!!viewRow}
        onClose={() => setViewRow(null)}
        kicker={t("faSr.goldInventoryTitle")}
        title={viewRow?.item_code?.trim() || "…"}
        actions={
          viewRow && Number(viewRow.closing_qty ?? 0) > 0 ? (
            <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => openEdit(viewRow)}>
              <Pencil className="mr-1.5 h-3.5 w-3.5" />
              {t("common.edit")}
            </Button>
          ) : null
        }
      >
        {viewRow ? (
          <div className="space-y-4">
            <DrawerCard title="Intake &amp; Branch">
              <div className="grid gap-3.5 sm:grid-cols-3">
                <ViewField label="Item Code" value={viewRow.item_code} />
                <ViewField label="Internal Purchase" value={displayPurchaseBranch(viewRow)} />
                <ViewField label="Register Date" value={viewRow.register_date} />
                <ViewField label="Goldsmith Date" value={viewRow.goldsmith_date} />
                <ViewField label="Stock Branch" value={displayStockBranch(viewRow)} />
                <ViewField label="Opening Qty" value={viewRow.opening_qty} />
                <ViewField label="Purchase Qty" value={viewRow.purchase_qty} />
                <ViewField label="Out Of Date" value={viewRow.out_of_date} />
                <ViewField label="Out Qty" value={viewRow.out_qty} />
                <ViewField label="Out Type" value={viewRow.out_type} />
              </div>
            </DrawerCard>
            <DrawerCard title="Item Specifications" className="bg-slate-50/60 dark:bg-slate-800/30">
              <div className="grid gap-3.5 sm:grid-cols-2">
                <ViewField label="Item Group" value={viewRow.item_group} />
                <ViewField label="Item Type" value={viewRow.item_type} />
                <ViewField label="Item Category" value={viewRow.item_category} />
                <ViewField label="Item Name" value={viewRow.item_name} />
                <ViewField label="Density" value={viewRow.density} />
                <ViewField label="Density Prefix" value={viewRow.density_prefix} />
                <ViewField label="Production Type" value={viewRow.production_type} />
                <ViewField label="Smith Name" value={viewRow.smith_name} />
                <ViewField label="Every long string/ring" value={viewRow.every_long_string_ring} />
              </div>
            </DrawerCard>
            <DrawerCard title="Weight Stage">
              <div className="overflow-x-auto">
                <div className="min-w-[400px] overflow-hidden rounded-lg border border-slate-200 dark:border-slate-700">
                  <div className="grid grid-cols-[minmax(0,1.4fr)_repeat(4,minmax(0,1fr))] bg-slate-50 px-3 py-2 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground dark:bg-slate-800/60">
                    <span>{trField("Weight Stage")}</span>
                    <span className="text-right">ကျပ်</span>
                    <span className="text-right">ပဲ</span>
                    <span className="text-right">ရွေး</span>
                    <span className="text-right">{trField("Gram")}</span>
                  </div>
                  {([
                    { label: "Original Weight", kyat: viewRow.original_kyat, pe: viewRow.original_pe, ywe: viewRow.original_ywe, gram: viewRow.original_gram },
                    { label: "Adjustment Weight", kyat: viewRow.adj_kyat, pe: viewRow.adj_pe, ywe: viewRow.adj_ywe, gram: viewRow.adjustment_gram },
                    { label: "Update Weight", kyat: viewRow.update_kyat, pe: viewRow.update_pe, ywe: viewRow.update_ywe, gram: viewRow.update_gram },
                  ]).map((r) => (
                    <div key={r.label} className="grid grid-cols-[minmax(0,1.4fr)_repeat(4,minmax(0,1fr))] items-center border-t border-slate-200 px-3 py-1.5 text-sm tabular-nums dark:border-slate-700">
                      <span className="pr-2 text-xs font-medium text-foreground">{trField(r.label)}</span>
                      <span className="text-right">{formatNum(r.kyat) || "—"}</span>
                      <span className="text-right">{formatNum(r.pe) || "—"}</span>
                      <span className="text-right">{formatNum(r.ywe) || "—"}</span>
                      <span className="text-right font-medium">{formatNum(r.gram) || "—"}</span>
                    </div>
                  ))}
                </div>
              </div>
            </DrawerCard>
            <DrawerCard title="Allowances">
              <div className="overflow-x-auto">
                <div className="min-w-[400px] overflow-hidden rounded-lg border border-slate-200 dark:border-slate-700">
                  <div className="grid grid-cols-[minmax(0,1.4fr)_repeat(4,minmax(0,1fr))] bg-slate-50 px-3 py-2 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground dark:bg-slate-800/60">
                    <span>{trField("Allowance Type")}</span>
                    <span className="text-right">ကျပ်</span>
                    <span className="text-right">ပဲ</span>
                    <span className="text-right">ရွေး</span>
                    <span className="text-right">{trField("Gram")}</span>
                  </div>
                  {([
                    { label: "ပန်းတိမ်အလျော့", kyat: viewRow.pan_theim_kyat, pe: viewRow.pan_theim_pe, ywe: viewRow.pan_theim_ywe, gram: viewRow.pan_theim_gram },
                    { label: "လက္ကားအလျော့", kyat: viewRow.let_khar_kyat, pe: viewRow.let_khar_pe, ywe: viewRow.let_khar_ywe, gram: viewRow.let_khar_gram },
                    { label: "လက်လီအလျော့", kyat: viewRow.let_lee_kyat, pe: viewRow.let_lee_pe, ywe: viewRow.let_lee_ywe, gram: viewRow.let_lee_gram },
                  ]).map((r) => (
                    <div key={r.label} className="grid grid-cols-[minmax(0,1.4fr)_repeat(4,minmax(0,1fr))] items-center border-t border-slate-200 px-3 py-1.5 text-sm tabular-nums dark:border-slate-700">
                      <span className="pr-2 text-xs font-medium text-foreground">{trField(r.label)}</span>
                      <span className="text-right">{formatNum(r.kyat) || "—"}</span>
                      <span className="text-right">{formatNum(r.pe) || "—"}</span>
                      <span className="text-right">{formatNum(r.ywe) || "—"}</span>
                      <span className="text-right font-medium">{formatNum(r.gram) || "—"}</span>
                    </div>
                  ))}
                </div>
              </div>
            </DrawerCard>
            <DrawerCard title="Stock &amp; Pricing Totals">
              <div className="grid gap-3.5 sm:grid-cols-3">
                <ViewField label="Gold Price" value={viewRow.gold_price} money />
                <ViewField label="ပန်းတိမ်လက်ခ" value={viewRow.pan_theim_fee} money />
                <ViewField label="လက္ကား လက်ခ" value={viewRow.let_khar_fee} money />
                <ViewField label="လက်လီ လက်ခ" value={viewRow.let_lee_fee} money />
                <ViewField label="ကျောက်ပွင့်ရေ" value={viewRow.gem_opening} />
                <ViewField label="ကျောတ်တန်ဖိုး" value={viewRow.gem_amount} money />
                <ViewField label="နာရီ ဒိုင်ခွက်ဖိုး" value={viewRow.plate_fee} money />
                <ViewField label="Purchase Amount" value={viewRow.purchase_amount} money />
                <ViewField label="Closing Qty" value={viewRow.closing_qty} />
                <ViewField label="Closing Gram" value={viewRow.closing_gram} />
              </div>
            </DrawerCard>
          </div>
        ) : null}
      </InventoryDrawer>

` + src.slice(editStart);
  count++;
  console.log("ok    view dialog -> drawer");
}
fs.writeFileSync(file, src);
console.log(count + " replacements applied");
