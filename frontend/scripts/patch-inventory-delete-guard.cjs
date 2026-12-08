// Layer 3 frontend: smart delete dialog + Deleted stock view + Restore action
// across all three inventory workbenches.
const fs = require("fs");
const path = require("path");

const BASE = path.join(__dirname, "..", "src", "modules", "fa-sr", "components");
const METALS = [
  { file: "diamond-inventory-workbench.tsx", metal: "diamond", perm: "fa_sr.diamond_stock.delete" },
  { file: "platinum-inventory-workbench.tsx", metal: "platinum", perm: "fa_sr.platinum_stock.delete" },
  { file: "gold-inventory-workbench.tsx", metal: "gold", perm: "fa_sr.gold_stock.delete" },
];

for (const m of METALS) {
  const file = path.join(BASE, m.file);
  let src = fs.readFileSync(file, "utf8");
  let n = 0;
  const swap = (from, to, label) => {
    if (!src.includes(from)) { console.log(`WARN  ${m.file}: ${label}`); return; }
    src = src.replace(from, () => to);
    n++;
    console.log(`ok    ${m.file}: ${label}`);
  };

  // 1. imports
  swap(
    'import { DeleteConfirmDialog } from "@/components/delete-confirm-dialog";',
    'import { InventoryDeleteDialog } from "@/modules/fa-sr/components/inventory-delete-dialog";\nimport { useAuthStore } from "@/lib/auth-store";',
    "imports"
  );

  // 2. lucide: + RotateCcw
  swap("Pencil, Plus, ShoppingBag", "Pencil, Plus, RotateCcw, ShoppingBag", "lucide RotateCcw");

  // 3. hooks import: + fetchFaSrInventoryDeleteCheck
  swap(
    '} from "@/modules/fa-sr/hooks";',
    '  fetchFaSrInventoryDeleteCheck,\n} from "@/modules/fa-sr/hooks";',
    "hooks import"
  );

  // 4. DraftRow type: + deleted_at
  swap(
    "\n};\n\ntype InlineMasterField =",
    "\n  deleted_at?: string | null;\n};\n\ntype InlineMasterField =",
    "DraftRow deleted_at"
  );

  // 5. fromApi mapping
  swap(
    "      out_type: row.out_type ?? null,",
    "      out_type: row.out_type ?? null,\n      deleted_at: row.deleted_at ?? null,",
    "fromApi deleted_at"
  );

  // 6. stockView unions (useState + onValueChange cast)
  swap(
    'useState<"all" | "in_stock" | "sold_out" | "transferred" | "transferred_out">("all")',
    'useState<"all" | "in_stock" | "sold_out" | "transferred" | "transferred_out" | "deleted">("all")',
    "stockView useState union"
  );
  swap(
    'value as "all" | "in_stock" | "sold_out" | "transferred" | "transferred_out")',
    'value as "all" | "in_stock" | "sold_out" | "transferred" | "transferred_out" | "deleted")',
    "stockView cast union"
  );

  // 7. mutations destructure: + restoreInventory
  swap(
    "    deleteInventory,\n",
    "    deleteInventory,\n    restoreInventory,\n",
    "destructure restoreInventory"
  );

  // 8. canManageDeleted after mutations destructure
  const mutAnchor = "} = useFaSr" + m.metal[0].toUpperCase() + m.metal.slice(1) + "InventoryMutations();";
  swap(
    mutAnchor,
    mutAnchor +
      "\n  const authUser = useAuthStore((s) => s.user);\n" +
      "  const canManageDeleted =\n" +
      "    !!authUser?.is_super_admin ||\n" +
      '    (authUser?.permissions ?? []).includes("' + m.perm + '");',
    "canManageDeleted"
  );

  // 9. fetch param: deleted passthrough
  swap(
    '    stockView: "all",',
    '    stockView: stockView === "deleted" ? "deleted" : "all",',
    "fetch stockView"
  );

  // 10. visibleRows: deleted branch
  swap(
    "  const visibleRows = useMemo(() => {\n",
    '  const visibleRows = useMemo(() => {\n    if (stockView === "deleted") return rows;\n',
    "visibleRows deleted"
  );

  // 11. row vars: deleted flag + bg + row class
  swap(
    '              const transferred = zeroClosing && row.out_type === "Transferred";',
    '              const transferred = zeroClosing && row.out_type === "Transferred";\n              const deleted = !!row.deleted_at;',
    "row deleted var"
  );
  swap(
    'const rowBg = transferred ? "bg-slate-50 dark:bg-slate-800/40" : "";',
    'const rowBg = transferred || deleted ? "bg-slate-50 dark:bg-slate-800/40" : "";',
    "rowBg deleted"
  );
  swap(
    'transferred && "text-slate-400 dark:text-slate-500"',
    '(transferred || deleted) && "text-slate-400 dark:text-slate-500"',
    "row dim deleted"
  );

  // 12. Deleted pill in item code cell
  swap(
    "                    {soldOut ? (",
    '                    {deleted ? (\n                      <span className="rounded-full bg-rose-100 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-rose-700 dark:bg-rose-500/15 dark:text-rose-300">\n                        {t("faSr.badgeDeleted")}\n                      </span>\n                    ) : soldOut ? (',
    "badge deleted"
  );

  // 13. Edit/Transfer/markSoldOut/Delete disabled on deleted rows
  swap(
    "                      disabled={busy || zeroClosing}",
    "                      disabled={busy || zeroClosing || deleted}",
    "edit disabled"
  );
  swap(
    "disabled={busy || !row.id || Number(row.closing_qty ?? 0) < 1}",
    "disabled={busy || !row.id || Number(row.closing_qty ?? 0) < 1 || deleted}",
    "transfer disabled"
  );
  swap(
    "                          disabled={busy || Number(row.closing_qty ?? 0) < 1}",
    "                          disabled={busy || Number(row.closing_qty ?? 0) < 1 || deleted}",
    "markSoldOut disabled"
  );
  swap(
    '                          variant="destructive"\n                          disabled={busy}',
    '                          variant="destructive"\n                          disabled={busy || deleted}',
    "delete item disabled"
  );

  // 14. Restore menu item before the separator
  swap(
    "                        <DropdownMenuSeparator />",
    '                        {deleted && canManageDeleted ? (\n                          <DropdownMenuItem\n                            disabled={busy}\n                            onClick={() => void confirmRestore(row)}\n                          >\n                            <RotateCcw className="h-4 w-4" />\n                            {t("faSr.restore")}\n                          </DropdownMenuItem>\n                        ) : null}\n                        <DropdownMenuSeparator />',
    "restore menu item"
  );

  // 15. confirmRestore handler after confirmDelete
  swap(
    "      setDeleteBusy(false);\n    }\n  };",
    "      setDeleteBusy(false);\n    }\n  };\n\n" +
    "  const confirmRestore = async (row: DraftRow) => {\n" +
    "    if (!row.id) return;\n" +
    "    const ok = await restoreInventory(row.id);\n" +
    "    if (ok) await refetch();\n" +
    "  };",
    "confirmRestore"
  );

  // 16. Deleted option in the stock view select
  swap(
    '<SelectItem value="transferred_out">{t("faSr.optTransferredOut")} ({stockViewCounts.transferred_out})</SelectItem>',
    '<SelectItem value="transferred_out">{t("faSr.optTransferredOut")} ({stockViewCounts.transferred_out})</SelectItem>\n' +
    '                {canManageDeleted ? (\n' +
    '                  <SelectItem value="deleted">\n' +
    '                    {t("faSr.stockViewDeleted")}{stockView === "deleted" ? ` (${rows.length})` : ""}\n' +
    "                  </SelectItem>\n" +
    "                ) : null}",
    "deleted option"
  );

  // 17. DeleteConfirmDialog -> InventoryDeleteDialog
  swap(
    "      <DeleteConfirmDialog\n        open={!!deleteTarget}\n        onOpenChange={(open) => {\n          if (!open) setDeleteTarget(null);\n        }}\n        label={deleteTarget?.item_code}\n        busy={deleteBusy}\n        onConfirm={confirmDelete}\n      />",
    "      <InventoryDeleteDialog\n        open={!!deleteTarget}\n        onOpenChange={(open) => {\n          if (!open) setDeleteTarget(null);\n        }}\n        itemCode={deleteTarget?.item_code}\n        busy={deleteBusy}\n        check={() =>\n          deleteTarget?.id\n            ? fetchFaSrInventoryDeleteCheck(\"" + m.metal + "\", deleteTarget.id)\n            : Promise.reject(new Error(\"missing id\"))\n        }\n        onConfirm={confirmDelete}\n      />",
    "delete dialog swap"
  );

  fs.writeFileSync(file, src);
  console.log(`${m.file}: ${n} edits\n`);
}
