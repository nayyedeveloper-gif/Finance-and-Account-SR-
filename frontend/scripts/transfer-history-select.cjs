// Adds checkbox column (leftmost), floating export bar (no delete), and a
// View action + detail dialog to the 3 transfer-history workbenches.
const fs = require("fs");
const path = require("path");

const DIR = path.join(__dirname, "..", "src", "modules", "fa-sr", "components");

const FILES = [
  { file: "diamond-transfer-history-workbench.tsx", metal: "diamond", type: "FaSrDiamondStockTransfer" },
  { file: "platinum-transfer-history-workbench.tsx", metal: "platinum", type: "FaSrPlatinumStockTransfer" },
  { file: "gold-transfer-history-workbench.tsx", metal: "gold", type: "FaSrGoldStockTransfer" },
];

function mustReplace(src, from, to, tag) {
  const idx = src.indexOf(from);
  if (idx === -1) throw new Error(`ANCHOR MISSING [${tag}]`);
  if (src.indexOf(from, idx + 1) !== -1) throw new Error(`ANCHOR NOT UNIQUE [${tag}]`);
  return src.replace(from, to);
}

for (const f of FILES) {
  const p = path.join(DIR, f.file);
  let src = fs.readFileSync(p, "utf8");

  src = mustReplace(src,
    `import { useMemo, useState } from "react";`,
    `import { useEffect, useMemo, useRef, useState } from "react";`,
    "reactImport");

  src = mustReplace(src,
    `import { Loader2 } from "lucide-react";`,
    `import { Eye, Loader2 } from "lucide-react";`,
    "lucide");

  src = mustReplace(src,
    `import type { FaSrBranch, ${f.type.replace("StockTransfer", "StockTransferItemStatus")} } from "@/modules/fa-sr/types";`,
    `import type { FaSrBranch, ${f.type}, ${f.type.replace("StockTransfer", "StockTransferItemStatus")} } from "@/modules/fa-sr/types";`,
    "typeImport");

  src = mustReplace(src,
    `import { trField, useI18n } from "@/lib/i18n/i18n-store";`,
    `import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { InventoryBulkActionBar } from "@/modules/fa-sr/components/inventory-bulk-delete-dialog";
import { downloadCsv } from "@/lib/csv";
import { trField, useI18n } from "@/lib/i18n/i18n-store";
import { toast } from "sonner";`,
    "imports");

  src = mustReplace(src,
    `  const [statusKey, setStatusKey] = useState(ALL_STATUSES);`,
    `  const [statusKey, setStatusKey] = useState(ALL_STATUSES);
  const [selectedIds, setSelectedIds] = useState<ReadonlySet<string>>(new Set());
  const [viewRow, setViewRow] = useState<${f.type} | null>(null);
  const headerCheckRef = useRef<HTMLInputElement>(null);`,
    "state");

  src = mustReplace(src,
    `  return (
    <div className="space-y-6">`,
    `  // Bulk selection — read-only actions only (view / export); history stays intact.
  const selectableGroups = useMemo(
    () => new Set(rows.map((r) => r.transfer_group)),
    [rows],
  );
  const selectedVisible = useMemo(
    () => [...selectedIds].filter((id) => selectableGroups.has(id)),
    [selectedIds, selectableGroups],
  );
  const allVisibleSelected =
    selectableGroups.size > 0 && selectedVisible.length === selectableGroups.size;

  useEffect(() => {
    if (headerCheckRef.current) {
      headerCheckRef.current.indeterminate = selectedVisible.length > 0 && !allVisibleSelected;
    }
  }, [selectedVisible.length, allVisibleSelected]);

  useEffect(() => {
    setSelectedIds((prev) => {
      const keep = new Set([...prev].filter((id) => selectableGroups.has(id)));
      return keep.size === prev.size ? prev : keep;
    });
  }, [selectableGroups]);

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
      for (const id of selectableGroups) {
        if (allVisibleSelected) next.delete(id);
        else next.add(id);
      }
      return next;
    });
  };

  const exportSelected = () => {
    const picked = rows.filter((r) => selectedIds.has(r.transfer_group));
    if (!picked.length) return;
    downloadCsv(
      "${f.metal}-stock-transfers.csv",
      ["Date", "Item Code", "From Branch", "To Branch", "Qty", "Item Status", "Reference", "Notes"],
      picked.map((r) => [
        r.movement_date,
        r.item_code,
        displayBranch(r.from_branch_id, r.from_branch),
        displayBranch(r.to_branch_id, r.to_branch),
        r.quantity,
        statusOf(r.item_status),
        r.reference_no,
        r.notes,
      ]),
    );
    toast.success(t("faSr.exportedRows", { count: picked.length }));
  };

  return (
    <div className="space-y-6">`,
    "helpers");

  src = mustReplace(src,
    `              <TableHead className="text-xs uppercase tracking-wide">{trField("Date")}</TableHead>`,
    `              <TableHead className="w-10">
                <input
                  ref={headerCheckRef}
                  type="checkbox"
                  className="h-4 w-4 cursor-pointer accent-slate-600"
                  checked={allVisibleSelected}
                  disabled={selectableGroups.size === 0}
                  onChange={toggleAllVisible}
                  title={t("faSr.selectAllRows")}
                />
              </TableHead>
              <TableHead className="text-xs uppercase tracking-wide">{trField("Date")}</TableHead>`,
    "checkHead");

  src = mustReplace(src,
    `              <TableHead className="text-xs uppercase tracking-wide">{trField("Notes")}</TableHead>`,
    `              <TableHead className="text-xs uppercase tracking-wide">{trField("Notes")}</TableHead>
              <TableHead className="w-16 text-right text-xs uppercase tracking-wide">{t("common.actions")}</TableHead>`,
    "actionsHead");

  src = src.replace(/colSpan={7}/g, "colSpan={9}");

  src = mustReplace(src,
    `                    <TableCell className="whitespace-nowrap">
                      {displayText(row.movement_date)}`,
    `                    <TableCell className="w-10">
                      <input
                        type="checkbox"
                        className="h-4 w-4 cursor-pointer accent-slate-600"
                        checked={selectedIds.has(row.transfer_group)}
                        onChange={() => toggleRowSelected(row.transfer_group)}
                        title={t("faSr.selectRow")}
                      />
                    </TableCell>
                    <TableCell className="whitespace-nowrap">
                      {displayText(row.movement_date)}`,
    "checkCell");

  src = mustReplace(src,
    `                      {displayText(row.notes)}
                    </TableCell>
                  </TableRow>`,
    `                      {displayText(row.notes)}
                    </TableCell>
                    <TableCell className="text-right">
                      <Button
                        type="button"
                        size="icon"
                        variant="ghost"
                        className="h-8 w-8"
                        onClick={() => setViewRow(row)}
                        title={t("common.view")}
                      >
                        <Eye className="h-4 w-4" />
                      </Button>
                    </TableCell>
                  </TableRow>`,
    "actionsCell");

  src = mustReplace(src,
    `        </Table>
      </div>
    </div>
  );
}`,
    `        </Table>
      </div>

      <InventoryBulkActionBar
        count={selectedVisible.length}
        onClear={() => setSelectedIds(new Set())}
        onExport={exportSelected}
      />

      <Dialog open={!!viewRow} onOpenChange={(o) => { if (!o) setViewRow(null); }}>
        <DialogContent className="sm:max-w-md" showCloseButton>
          <DialogHeader>
            <DialogTitle>
              {t("faSr.transferDetailTitle")}{viewRow?.item_code ? \` — \${viewRow.item_code}\` : ""}
            </DialogTitle>
          </DialogHeader>
          {viewRow ? (
            <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
              <div>
                <dt className="text-xs text-muted-foreground">{trField("Date")}</dt>
                <dd className="font-medium">{displayText(viewRow.movement_date)}</dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">{trField("Item Code")}</dt>
                <dd className="font-medium">{displayText(viewRow.item_code)}</dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">{trField("From Branch")}</dt>
                <dd className="font-medium">{displayText(displayBranch(viewRow.from_branch_id, viewRow.from_branch))}</dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">{trField("To Branch")}</dt>
                <dd className="font-medium">{displayText(displayBranch(viewRow.to_branch_id, viewRow.to_branch))}</dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">{trField("Qty")}</dt>
                <dd className="font-medium tabular-nums">{displayText(viewRow.quantity)}</dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">{trField("Current Item Status")}</dt>
                <dd>
                  <span className={cn("inline-flex rounded-full px-2 py-0.5 text-xs font-medium", STATUS_META[statusOf(viewRow.item_status)].badgeClass)}>
                    {trField(STATUS_META[statusOf(viewRow.item_status)].label)}
                  </span>
                </dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">{trField("Reference")}</dt>
                <dd className="font-medium">{displayText(viewRow.reference_no)}</dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">{trField("Notes")}</dt>
                <dd className="font-medium">{displayText(viewRow.notes)}</dd>
              </div>
            </dl>
          ) : null}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setViewRow(null)}>
              {t("common.close")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}`,
    "pillDialog");

  fs.writeFileSync(p, src);
  console.log(`${f.file}: patched`);
}
console.log("done");
