const fs = require("fs");
const p = "src/modules/fa-sr/components/platinum-inventory-workbench.tsx";
let s = fs.readFileSync(p, "utf8");

const start = s.indexOf("      <Dialog open={!!viewRow}");
const endMarker = "      <Dialog open={!!transferSource}";
const end = s.indexOf(endMarker);
if (start < 0 || end < 0 || end <= start) {
  console.error("markers not found", start, end);
  process.exit(1);
}

const drawers = `      {/* View drawer — read-only card layout, Edit toggle in the header */}
      <InventoryDrawer
        open={!!viewRow}
        onClose={() => setViewRow(null)}
        kicker={t("faSr.platinumInventoryTitle")}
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
                <ViewField label="Colour Type" value={viewRow.colour_type} />
                <ViewField label="Every long string/ring" value={viewRow.every_long_string_ring} />
              </div>
            </DrawerCard>
            <DrawerCard title="Weight &amp; Pricing">
              <div className="grid gap-3.5 sm:grid-cols-3">
                <ViewField label="Original Gram" value={viewRow.original_gram} />
                <ViewField label="Adjustment Gram" value={viewRow.adjustment_gram} />
                <ViewField label="1 Gram Price" value={viewRow.gram_price} money />
              </div>
            </DrawerCard>
            <DrawerCard title="Calculated Totals">
              <div className="grid grid-cols-2 gap-3 rounded-lg bg-slate-100 px-3 py-3 dark:bg-slate-800/60 sm:grid-cols-4">
                <ViewField label="Ready to Sale Gram" value={viewRow.ready_to_sale_gram} />
                <ViewField label="Purchase Amount" value={viewRow.purchase_amount} money />
                <ViewField label="Closing Qty" value={viewRow.closing_qty} />
                <ViewField label="Closing Gram" value={viewRow.closing_gram} />
              </div>
            </DrawerCard>
          </div>
        ) : null}
      </InventoryDrawer>

      {/* Edit / New purchase drawer — same card layout with editable inputs */}
      <InventoryDrawer
        open={!!editRow}
        onClose={() => {
          if (!editSaving) setEditRow(null);
        }}
        kicker={t("faSr.platinumInventoryTitle")}
        title={
          \`\${isNewPurchase ? t("faSr.newPurchase") : t("common.edit")}\` +
          (editRow?.item_code?.trim() ? \` — \${editRow.item_code.trim()}\` : "")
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
                      // New purchases: stock location defaults to the purchase branch.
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
                {renderMasterField("colour_type", "Colour Type", colorTypeRows ?? [], trField("Select colour type…"))}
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

            {/* Card 3 — Weight & Pricing (editable) */}
            <DrawerCard title="Weight &amp; Pricing">
              <div className="grid gap-3.5 sm:grid-cols-3">
                {(
                  [
                    ["original_gram", "Original Gram", "g"],
                    ["adjustment_gram", "Adjustment Gram", "g"],
                    ["gram_price", "1 Gram Price", "Ks"],
                  ] as const
                ).map(([key, label, unit]) => (
                  <div key={key} className="space-y-1.5">
                    <FieldLabel>{label}</FieldLabel>
                    <UnitDecimalInput
                      unit={unit}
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
              </div>
            </DrawerCard>

            {/* Card 4 — Calculated Totals (shaded formula strip) */}
            <DrawerCard title="Calculated Totals">
              <div className="grid grid-cols-2 gap-3 rounded-lg bg-slate-100 px-3 py-3 dark:bg-slate-800/60 sm:grid-cols-4">
                <ViewField label="Ready to Sale Gram" value={editRow.ready_to_sale_gram} />
                <ViewField label="Purchase Amount" value={editRow.purchase_amount} money />
                <ViewField label="Closing Qty" value={editRow.closing_qty} />
                <ViewField label="Closing Gram" value={editRow.closing_gram} />
              </div>
            </DrawerCard>
          </div>
        ) : null}
      </InventoryDrawer>

`;

s = s.slice(0, start) + drawers + s.slice(end);
fs.writeFileSync(p, s);
console.log("drawer swap done");
