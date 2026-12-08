// Adds checkbox column + selection state + floating bulk action bar +
// bulk delete dialog wiring to the 3 inventory workbenches.
const fs = require("fs");
const path = require("path");

const DIR = path.join(__dirname, "..", "src", "modules", "fa-sr", "components");

const FILES = [
  { file: "diamond-inventory-workbench.tsx", metal: "diamond", rowSpan: false },
  { file: "platinum-inventory-workbench.tsx", metal: "platinum", rowSpan: false },
  { file: "gold-inventory-workbench.tsx", metal: "gold", rowSpan: true },
];

function mustReplace(src, from, to, tag) {
  const idx = src.indexOf(from);
  if (idx === -1) throw new Error(`ANCHOR MISSING [${tag}]: ${JSON.stringify(from.slice(0, 100))}`);
  const second = src.indexOf(from, idx + 1);
  if (second !== -1) throw new Error(`ANCHOR NOT UNIQUE [${tag}]: ${JSON.stringify(from.slice(0, 100))}`);
  return src.replace(from, to);
}

for (const f of FILES) {
  const p = path.join(DIR, f.file);
  let src = fs.readFileSync(p, "utf8");

  // 1) react import — add useRef
  src = mustReplace(src,
    `import { useEffect, useMemo, useState, type ReactNode } from "react";`,
    `import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";`,
    "reactImport");

  // 2) hooks imports
  src = mustReplace(src,
    `  fetchFaSrInventoryDeleteCheck,`,
    `  fetchFaSrInventoryDeleteCheck,\n  fetchFaSrInventoryBulkDeleteCheck,\n  bulkDeleteFaSrInventories,`,
    "hooksImport");

  // 3) bulk dialog import
  src = mustReplace(src,
    `import { InventoryDeleteDialog } from "@/modules/fa-sr/components/inventory-delete-dialog";`,
    `import { InventoryDeleteDialog } from "@/modules/fa-sr/components/inventory-delete-dialog";\nimport { InventoryBulkActionBar, InventoryBulkDeleteDialog } from "@/modules/fa-sr/components/inventory-bulk-delete-dialog";`,
    "dialogImport");

  // 4) shift ITEM_CODE sticky left offset by the 36px checkbox column
  src = mustReplace(src,
    `"!sticky !left-0 !top-0`,
    `"!sticky !left-9 !top-0`,
    "itemHeadLeft");
  src = mustReplace(src,
    `"!sticky !left-0 !z-10`,
    `"!sticky !left-9 !z-10`,
    "itemCellLeft");

  // 5) checkbox column consts after ITEM_CODE_CELL
  src = mustReplace(src,
    `const ITEM_CODE_CELL =
  "!sticky !left-9 !z-10 !border-r !border-slate-200 dark:!border-slate-700 p-1.5 bg-card font-medium group-hover:bg-muted/60";`,
    `const ITEM_CODE_CELL =
  "!sticky !left-9 !z-10 !border-r !border-slate-200 dark:!border-slate-700 p-1.5 bg-card font-medium group-hover:bg-muted/60";

// 36px bulk-select checkbox column pinned just left of ITEM CODE.
const CHECK_HEAD =
  "!sticky !left-0 !top-0 !z-20 w-9 min-w-9 max-w-9 h-11 !bg-slate-50 dark:!bg-slate-900 !border-r !border-slate-200 dark:!border-slate-700 text-center";
const CHECK_CELL =
  "!sticky !left-0 !z-10 !border-r !border-slate-200 dark:!border-slate-700 p-1.5 text-center bg-card group-hover:bg-muted/60";`,
    "checkConsts");

  // 6) COL_COUNT += 1
  src = src.replace(/const COL_COUNT = (\d+);/, (m, n) => `const COL_COUNT = ${Number(n) + 1};`);

  // 7) selection state
  src = mustReplace(src,
    `  const [deleteBusy, setDeleteBusy] = useState(false);`,
    `  const [deleteBusy, setDeleteBusy] = useState(false);
  const [selectedIds, setSelectedIds] = useState<ReadonlySet<string>>(new Set());
  const [bulkDeleteOpen, setBulkDeleteOpen] = useState(false);
  const [bulkBusy, setBulkBusy] = useState(false);
  const headerCheckRef = useRef<HTMLInputElement>(null);`,
    "state");

  // 8) selection helpers before filtersActive
  src = mustReplace(src,
    `  const filtersActive =`,
    `  // Bulk selection — persisted rows that are not already in the archive.
  const selectableIds = useMemo(
    () => new Set(visibleRows.filter((r) => r.id && !r.deleted_at).map((r) => r.id as string)),
    [visibleRows],
  );
  const selectedVisible = useMemo(
    () => [...selectedIds].filter((id) => selectableIds.has(id)),
    [selectedIds, selectableIds],
  );
  const allVisibleSelected =
    selectableIds.size > 0 && selectedVisible.length === selectableIds.size;

  useEffect(() => {
    if (headerCheckRef.current) {
      headerCheckRef.current.indeterminate = selectedVisible.length > 0 && !allVisibleSelected;
    }
  }, [selectedVisible.length, allVisibleSelected]);

  // Prune ids that left the current result set — skipped rows stay checked so
  // the user can inspect them right after a bulk delete.
  useEffect(() => {
    setSelectedIds((prev) => {
      const keep = new Set([...prev].filter((id) => selectableIds.has(id)));
      return keep.size === prev.size ? prev : keep;
    });
  }, [selectableIds]);

  const toggleRowSelected = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleAllVisible = () => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      for (const id of selectableIds) {
        if (allVisibleSelected) next.delete(id);
        else next.add(id);
      }
      return next;
    });
  };

  const filtersActive =`,
    "helpers");

  // 9) confirmBulkDelete before confirmRestore
  src = mustReplace(src,
    `  const confirmRestore = async (row: DraftRow) => {`,
    `  const confirmBulkDelete = async (ids: string[], force: boolean) => {
    if (!ids.length || bulkBusy) return;
    setBulkBusy(true);
    try {
      const result = await bulkDeleteFaSrInventories("${f.metal}", ids, force);
      if (!result) return;
      // Keep skipped (protected) rows checked for immediate inspection.
      setSelectedIds(new Set(result.skipped.map((s) => s.id)));
      setBulkDeleteOpen(false);
      if (result.skipped.length) {
        toast.success(t("faSr.bulkDoneSkipped", { count: result.deleted.length, skipped: result.skipped.length }));
      } else {
        toast.success(t("faSr.bulkDone", { count: result.deleted.length }));
      }
      await refetch();
    } finally {
      setBulkBusy(false);
    }
  };

  const confirmRestore = async (row: DraftRow) => {`,
    "confirmBulk");

  // 10) header checkbox before ITEM CODE head
  const itemHead = f.rowSpan
    ? `            <TableHead rowSpan={2} className={ITEM_CODE_HEAD}>`
    : `            <TableHead className={ITEM_CODE_HEAD}>`;
  const checkHead = f.rowSpan
    ? `            <TableHead rowSpan={2} className={CHECK_HEAD}>
              <input
                ref={headerCheckRef}
                type="checkbox"
                className="h-4 w-4 cursor-pointer accent-slate-600"
                checked={allVisibleSelected}
                disabled={selectableIds.size === 0}
                onChange={toggleAllVisible}
                title={t("faSr.selectAllRows")}
              />
            </TableHead>
`
    : `            <TableHead className={CHECK_HEAD}>
              <input
                ref={headerCheckRef}
                type="checkbox"
                className="h-4 w-4 cursor-pointer accent-slate-600"
                checked={allVisibleSelected}
                disabled={selectableIds.size === 0}
                onChange={toggleAllVisible}
                title={t("faSr.selectAllRows")}
              />
            </TableHead>
`;
  src = mustReplace(src, itemHead, checkHead + itemHead, "checkHead");

  // 11) row checkbox before ITEM CODE cell
  src = mustReplace(src,
    `                <TableCell className={cn(ITEM_CODE_CELL, rowBg || "bg-background")}>`,
    `                <TableCell className={cn(CHECK_CELL, rowBg || "bg-background")}>
                  {row.id && !deleted ? (
                    <input
                      type="checkbox"
                      className="h-4 w-4 cursor-pointer accent-slate-600"
                      checked={selectedIds.has(row.id)}
                      disabled={busy}
                      onChange={() => toggleRowSelected(row.id as string)}
                      title={t("faSr.selectRow")}
                    />
                  ) : null}
                </TableCell>
                <TableCell className={cn(ITEM_CODE_CELL, rowBg || "bg-background")}>`,
    "checkCell");

  // 12) selected-row highlight
  src = mustReplace(src,
    `              const rowBg = transferred || deleted ? "bg-slate-50 dark:bg-slate-800/40" : "";`,
    `              const selected = !!row.id && selectedIds.has(row.id);
              const rowBg = transferred || deleted ? "bg-slate-50 dark:bg-slate-800/40" : selected ? "bg-blue-50/70 dark:bg-blue-500/10" : "";`,
    "rowBg");

  // 13) floating pill after </Table>
  src = mustReplace(src,
    `      </Table>`,
    `      </Table>

      <InventoryBulkActionBar
        count={selectedVisible.length}
        busy={bulkBusy || ioBusy}
        onClear={() => setSelectedIds(new Set())}
        onExport={() => exportInventories("xlsx", { ids: selectedVisible.join(",") })}
        onDelete={() => setBulkDeleteOpen(true)}
      />`,
    "pill");

  // 14) bulk dialog before InventoryDeleteDialog
  src = mustReplace(src,
    `      <InventoryDeleteDialog`,
    `      <InventoryBulkDeleteDialog
        open={bulkDeleteOpen}
        onOpenChange={setBulkDeleteOpen}
        ids={selectedVisible}
        busy={bulkBusy}
        canForce={!!authUser?.is_super_admin}
        check={(ids) => fetchFaSrInventoryBulkDeleteCheck("${f.metal}", ids)}
        onConfirm={confirmBulkDelete}
      />

      <InventoryDeleteDialog`,
    "bulkDialog");

  fs.writeFileSync(p, src);
  console.log(`${f.file}: patched`);
}
console.log("done");
