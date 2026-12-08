// Part 2: gold edit Dialog -> edit drawer (weight-stage grid, allowance grid, totals).
const fs = require("fs");
const path = require("path");
const file = path.join(__dirname, "..", "src", "modules", "fa-sr", "components", "gold-inventory-workbench.tsx");
let src = fs.readFileSync(file, "utf8");

const editStart = src.indexOf("      <Dialog\n        open={!!editRow}");
const transferStart = src.indexOf("      <Dialog open={!!transferSource}");
if (editStart === -1 || transferStart === -1 || transferStart <= editStart) {
  console.log("WARN  bounds", editStart, transferStart);
  process.exit(1);
}

const NEW_EDIT = `      <InventoryDrawer
        open={!!editRow}
        onClose={() => {
          if (!editSaving) setEditRow(null);
        }}
        kicker={t("faSr.goldInventoryTitle")}
        title={
          (isNewPurchase ? t("faSr.newPurchase") : t("common.edit")) +
          (editRow?.item_code?.trim() ? " — " + editRow.item_code.trim() : "")
        }
        footer={
          <>
            {(isNewPurchase && editMissingRequired) || editBlankCode ? (
              <p className="w-full text-left text-xs text-muted-foreground sm:order-first sm:mr-auto sm:w-auto">
                {t("faSr.requiredHint")}
              </p>
            ) : null}
            <Button
              type="button"
              variant="outline"
              disabled={editBusy}
              onClick={() => setEditRow(null)}
            >
              {t("common.cancel")}
            </Button>
            <Button
              type="button"
              disabled={editBusy || !editRow || editDuplicateCode || editBlankCode}
              onClick={() => void saveEditDialog()}
            >
              {editSaving ? (
                <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />
              ) : null}
              {isNewPurchase ? t("faSr.savePurchase") : t("common.save")}
            </Button>
          </>
        }
      >
        {editRow ? (
          <div className="space-y-4 [&_input]:h-9 [&_input]:border-slate-300 [&_input]:bg-background [&_button[role=combobox]]:h-9 [&_button[role=combobox]]:border-slate-300 dark:[&_input]:bg-background/60">
            {/* Card 1 — Intake & Branch */}
            <DrawerCard title="Intake &amp; Branch">
              <div className="grid gap-3.5 sm:grid-cols-3">
                <div className="space-y-1.5">
                  <FieldLabel required>Item Code</FieldLabel>
                  <Input
                    value={editRow.item_code ?? ""}
                    disabled={editSaving || (!editRow.id && lookingUp === editRow.clientKey)}
                    placeholder={
                      editRow.id
                        ? t("faSr.phItemCodeFix")
                        : t("faSr.phItemCodeNew")
                    }
                    onChange={(e) => patchEdit({ item_code: e.target.value || null })}
                    onBlur={(e) => {
                      if (!editRow.id && !existingItemCodes.has(e.target.value.trim())) {
                        void applyEditLookup(e.target.value);
                      }
                    }}
                  />
                  {isNewPurchase ? (
                    editDuplicateCode ? (
                      <p className="text-xs font-medium text-destructive">
                        {t("faSr.errDupItemCode", { code: editRow.item_code?.trim() ?? "" })}
                      </p>
                    ) : (
                      <p className="text-xs text-muted-foreground">
                        {t("faSr.hintItemCodeUnique")}
                      </p>
                    )
                  ) : null}
                </div>
                <div className="space-y-1.5">
                  <FieldLabel required={isNewPurchase}>Internal Purchase</FieldLabel>
                  <SearchableSelect
                    value={editRow.branch_id ?? ""}
                    disabled={editBusy || !isNewPurchase}
                    placeholder={t("faSr.selectBranchPh")}
                    searchPlaceholder={t("faSr.searchBranchPh")}
                    options={branchSelectOptions}
                    triggerClassName="h-9"
                    onChange={(value) => {
                      const branch = value ? branchById.get(value) : undefined;
                      patchEdit({
                        branch_id: value || null,
                        internal_purchase: branch ? branch.name : editRow.internal_purchase,
                        ...(isNewPurchase
                          ? {
                              stock_branch_id: value || null,
                              stock_branch: branch ? branch.name : editRow.stock_branch,
                            }
                          : {}),
                      });
                    }}
                  />
                  <p className="text-xs text-muted-foreground">
                    {t("faSr.hintIntakeBranch")}
                  </p>
                  {!editRow.branch_id && editRow.internal_purchase ? (
                    <p className="text-xs text-amber-600 dark:text-amber-400">
                      {t("faSr.legacyUnlinked", { value: editRow.internal_purchase ?? "" })}
                    </p>
                  ) : null}
                </div>
                <div className="space-y-1.5">
                  <FieldLabel required={isNewPurchase}>Register Date</FieldLabel>
                  <Input
                    type="date"
                    value={editRow.register_date ?? ""}
                    disabled={editBusy}
                    onChange={(e) =>
                      patchEdit({ register_date: e.target.value || null })
                    }
                  />
                </div>
                <div className="space-y-1.5">
                  <FieldLabel>Goldsmith Date</FieldLabel>
                  <Input
                    type="date"
                    value={editRow.goldsmith_date ?? ""}
                    disabled={editBusy}
                    onChange={(e) =>
                      patchEdit({ goldsmith_date: e.target.value || null })
                    }
                  />
                </div>
                <div className="space-y-1.5">
                  <FieldLabel>Opening Qty</FieldLabel>
                  <DecimalInput
                    className="text-right tabular-nums"
                    inputMode="decimal"
                    disabled={editBusy}
                    value={
                      editRow.opening_qty == null ||
                      Number.isNaN(Number(editRow.opening_qty))
                        ? ""
                        : String(editRow.opening_qty)
                    }
                    onChange={(e) =>
                      patchEdit({ opening_qty: parseNum(e.target.value) })
                    }
                  />
                </div>
                <div className="space-y-1.5">
                  <FieldLabel required={isNewPurchase}>Purchase Qty</FieldLabel>
                  <DecimalInput
                    className="text-right tabular-nums"
                    inputMode="decimal"
                    disabled={editBusy}
                    value={
                      editRow.purchase_qty == null ||
                      Number.isNaN(Number(editRow.purchase_qty))
                        ? ""
                        : String(editRow.purchase_qty)
                    }
                    onChange={(e) =>
                      patchEdit({ purchase_qty: parseNum(e.target.value) })
                    }
                  />
                </div>
                {!isNewPurchase ? (
                  <div className="space-y-1.5">
                    <FieldLabel>Stock Branch</FieldLabel>
                    <SearchableSelect
                      value={editRow.stock_branch_id ?? ""}
                      disabled={editBusy}
                      placeholder={t("faSr.selectStockBranchPh")}
                      searchPlaceholder={t("faSr.searchBranchPh")}
                      options={branchSelectOptions}
                      triggerClassName="h-9"
                      onChange={(value) => {
                        const branch = value ? branchById.get(value) : undefined;
                        patchEdit({
                          stock_branch_id: value || null,
                          stock_branch: branch ? branch.name : editRow.stock_branch,
                        });
                      }}
                    />
                    {!editRow.stock_branch_id && editRow.stock_branch ? (
                      <p className="text-xs text-amber-600 dark:text-amber-400">
                        {t("faSr.legacyUnlinkedReselect", { value: editRow.stock_branch ?? "" })}
                      </p>
                    ) : null}
                  </div>
                ) : null}
              </div>
            </DrawerCard>

            {/* Card 2 — Item Specifications */}
            <DrawerCard title="Item Specifications" className="bg-slate-50/60 dark:bg-slate-800/30">
              <div className="grid gap-3.5 sm:grid-cols-2">
                {renderMasterField("item_group", "Item Group", itemGroupRows, trField("Select group…"))}
                {renderMasterField("item_type", "Item Type", itemTypeRows, trField("Select type…"))}
                {renderMasterField("item_category", "Item Category", itemCategoryRows, trField("Select category…"))}
                <div className="space-y-1.5">
                  <FieldLabel>Item Name</FieldLabel>
                  <Input
                    value={editRow.item_name ?? ""}
                    disabled={editBusy}
                    onChange={(e) => patchEdit({ item_name: e.target.value || null })}
                  />
                </div>
                {renderMasterField("density", "Density", densityRows ?? [], trField("Select density…"))}
                <div className="space-y-1.5">
                  <FieldLabel>Density Prefix</FieldLabel>
                  <Input
                    value={editRow.density_prefix ?? ""}
                    disabled={editBusy}
                    onChange={(e) => patchEdit({ density_prefix: e.target.value || null })}
                  />
                </div>
                {renderMasterField("production_type", "Production Type", productionTypeRows, trField("Select production type…"))}
                {renderMasterField("smith_name", "Smith Name", smithRows ?? [], trField("Select smith…"))}
                <div className="space-y-1.5 sm:col-span-2">
                  <FieldLabel>Every long string/ring</FieldLabel>
                  <Input
                    value={editRow.every_long_string_ring ?? ""}
                    disabled={editBusy}
                    onChange={(e) => patchEdit({ every_long_string_ring: e.target.value || null })}
                  />
                </div>
              </div>
            </DrawerCard>

            {/* Card 3 — Weight Stage (က / ပ / ရွေး / Gram) */}
            <DrawerCard title="Weight Stage">
              <div className="overflow-x-auto">
                <div className="min-w-[400px] space-y-2">
                  <div className="grid grid-cols-[minmax(0,1.4fr)_repeat(4,minmax(0,1fr))] items-center gap-2 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                    <span>{trField("Weight Stage")}</span>
                    <span className="text-right">ကျပ်</span>
                    <span className="text-right">ပဲ</span>
                    <span className="text-right">ရွေး</span>
                    <span className="text-right">{trField("Gram")}</span>
                  </div>
                  <div className="grid grid-cols-[minmax(0,1.4fr)_repeat(4,minmax(0,1fr))] items-center gap-2">
                    <span className="pr-2 text-xs font-medium text-foreground">{trField("Original Weight")}</span>
                    {(["original_kyat", "original_pe", "original_ywe"] as const).map((key) => (
                      <DecimalInput
                        key={key}
                        inputMode="decimal"
                        className="h-9 text-right tabular-nums"
                        disabled={editBusy}
                        value={
                          editRow[key] == null || Number.isNaN(Number(editRow[key]))
                            ? ""
                            : String(editRow[key])
                        }
                        onChange={(e) => patchEdit({ [key]: parseNum(e.target.value) })}
                      />
                    ))}
                    <ShadedCell value={editRow.original_gram} />
                  </div>
                  <div className="grid grid-cols-[minmax(0,1.4fr)_repeat(4,minmax(0,1fr))] items-center gap-2">
                    <span className="pr-2 text-xs font-medium text-foreground">{trField("Adjustment Weight")}</span>
                    <ShadedCell value={editRow.adj_kyat} />
                    <ShadedCell value={editRow.adj_pe} />
                    <ShadedCell value={editRow.adj_ywe} />
                    <UnitDecimalInput
                      unit="g"
                      inputMode="decimal"
                      disabled={editBusy}
                      value={
                        editRow.adjustment_gram == null ||
                        Number.isNaN(Number(editRow.adjustment_gram))
                          ? ""
                          : String(editRow.adjustment_gram)
                      }
                      onChange={(e) =>
                        patchEdit({ adjustment_gram: parseNum(e.target.value) })
                      }
                    />
                  </div>
                  <div className="grid grid-cols-[minmax(0,1.4fr)_repeat(4,minmax(0,1fr))] items-center gap-2 rounded-md bg-slate-50 py-1.5 dark:bg-slate-800/40">
                    <span className="pr-2 text-xs font-semibold text-foreground">{trField("Update Weight")}</span>
                    <ShadedCell value={editRow.update_kyat} />
                    <ShadedCell value={editRow.update_pe} />
                    <ShadedCell value={editRow.update_ywe} />
                    <ShadedCell value={editRow.update_gram} strong />
                  </div>
                </div>
              </div>
            </DrawerCard>

            {/* Card 4 — Allowances (ပန်းတိမ် / လက္ကား / လက်လီ) */}
            <DrawerCard title="Allowances">
              <div className="overflow-x-auto">
                <div className="min-w-[400px] space-y-2">
                  <div className="grid grid-cols-[minmax(0,1.4fr)_repeat(4,minmax(0,1fr))] items-center gap-2 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                    <span>{trField("Allowance Type")}</span>
                    <span className="text-right">ကျပ်</span>
                    <span className="text-right">ပဲ</span>
                    <span className="text-right">ရွေး</span>
                    <span className="text-right">{trField("Gram")}</span>
                  </div>
                  {([
                    { label: "ပန်းတိမ်အလျော့", keys: ["pan_theim_kyat", "pan_theim_pe", "pan_theim_ywe"] as const, gram: editRow.pan_theim_gram },
                    { label: "လက္ကားအလျော့", keys: ["let_khar_kyat", "let_khar_pe", "let_khar_ywe"] as const, gram: editRow.let_khar_gram },
                    { label: "လက်လီအလျော့", keys: ["let_lee_kyat", "let_lee_pe", "let_lee_ywe"] as const, gram: editRow.let_lee_gram },
                  ]).map((r) => (
                    <div key={r.label} className="grid grid-cols-[minmax(0,1.4fr)_repeat(4,minmax(0,1fr))] items-center gap-2">
                      <span className="pr-2 text-xs font-medium text-foreground">{trField(r.label)}</span>
                      {r.keys.map((key) => (
                        <DecimalInput
                          key={key}
                          inputMode="decimal"
                          className="h-9 text-right tabular-nums"
                          disabled={editBusy}
                          value={
                            editRow[key] == null || Number.isNaN(Number(editRow[key]))
                              ? ""
                              : String(editRow[key])
                          }
                          onChange={(e) => patchEdit({ [key]: parseNum(e.target.value) })}
                        />
                      ))}
                      <ShadedCell value={r.gram} />
                    </div>
                  ))}
                </div>
              </div>
            </DrawerCard>

            {/* Card 5 — Stock & Pricing Totals */}
            <DrawerCard title="Stock &amp; Pricing Totals" className="p-0 overflow-hidden" titleClassName="px-4 pt-4">
              <div className="grid gap-3.5 px-4 sm:grid-cols-3">
                {([
                  ["gold_price", "Gold Price"],
                  ["pan_theim_fee", "ပန်းတိမ်လက်ခ"],
                  ["let_khar_fee", "လက္ကား လက်ခ"],
                  ["let_lee_fee", "လက်လီ လက်ခ"],
                  ["gem_amount", "ကျောတ်တန်ဖိုး"],
                  ["plate_fee", "နာရီ ဒိုင်ခွက်ဖိုး"],
                ] as const).map(([key, label]) => (
                  <div className="space-y-1.5" key={key}>
                    <FieldLabel>{label}</FieldLabel>
                    <UnitDecimalInput
                      unit="Ks"
                      inputMode="decimal"
                      disabled={editBusy}
                      value={
                        editRow[key] == null || Number.isNaN(Number(editRow[key]))
                          ? ""
                          : String(editRow[key])
                      }
                      onChange={(e) => patchEdit({ [key]: parseNum(e.target.value) })}
                    />
                  </div>
                ))}
                <div className="space-y-1.5">
                  <FieldLabel>ကျောက်ပွင့်ရေ</FieldLabel>
                  <DecimalInput
                    inputMode="decimal"
                    className="h-9 text-right tabular-nums"
                    disabled={editBusy}
                    value={
                      editRow.gem_opening == null ||
                      Number.isNaN(Number(editRow.gem_opening))
                        ? ""
                        : String(editRow.gem_opening)
                    }
                    onChange={(e) => patchEdit({ gem_opening: parseNum(e.target.value) })}
                  />
                </div>
              </div>
              <div className="mt-4 grid gap-3 border-t border-slate-200 bg-slate-100 px-4 py-3 dark:border-slate-700 dark:bg-slate-800/60 sm:grid-cols-3">
                <ViewField label="Purchase Amount" value={editRow.purchase_amount} money />
                <ViewField label="Closing Qty" value={editRow.closing_qty} />
                <ViewField label="Closing Gram" value={editRow.closing_gram} />
              </div>
            </DrawerCard>
          </div>
        ) : null}
      </InventoryDrawer>

`;

src = src.slice(0, editStart) + NEW_EDIT + src.slice(transferStart);
fs.writeFileSync(file, src);
console.log("ok  edit dialog -> drawer");
