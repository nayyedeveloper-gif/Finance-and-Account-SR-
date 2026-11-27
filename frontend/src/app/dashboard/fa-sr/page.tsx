"use client";

import { useEffect, useMemo, useState } from "react";
import { StockWorkbench } from "@/modules/fa-sr/components";
import { getStockBranchLabels } from "@/modules/fa-sr/components/stock-item-form-fields";
import { useFaSrStocks } from "@/modules/fa-sr/hooks";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Loader2 } from "lucide-react";

const DEFAULT_STOCK_KEY = "diamond";
const ALL_BRANCHES = "__all__";

export default function FaSrPage() {
  const { data: stocks, loading } = useFaSrStocks();
  const [stockKey, setStockKey] = useState<string>(DEFAULT_STOCK_KEY);
  const [branchKey, setBranchKey] = useState<string>(ALL_BRANCHES);
  const [dataBranches, setDataBranches] = useState<string[]>([]);

  useEffect(() => {
    if (!stocks?.length) return;
    const current = stocks.find((s) => s.key === stockKey);
    if (current) return;

    const fallback =
      stocks.find((s) => s.key === DEFAULT_STOCK_KEY) ??
      stocks.find((s) => s.available) ??
      stocks[0];
    if (fallback) setStockKey(fallback.key);
  }, [stocks, stockKey]);

  useEffect(() => {
    setBranchKey(ALL_BRANCHES);
    setDataBranches([]);
  }, [stockKey]);

  const selected = useMemo(
    () => (stocks ?? []).find((s) => s.key === stockKey) ?? null,
    [stocks, stockKey],
  );

  const branchOptions = useMemo(() => {
    const known = getStockBranchLabels(stockKey);
    return Array.from(new Set([...known, ...dataBranches])).sort((a, b) =>
      a.localeCompare(b),
    );
  }, [stockKey, dataBranches]);

  const title = selected ? `${selected.label} Inventory` : "F&A (SR)";
  const activeBranch = branchKey === ALL_BRANCHES ? "" : branchKey;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <p className="text-sm text-muted-foreground">F&amp;A (SR)</p>
          <h1 className="text-2xl font-semibold tracking-tight text-foreground">{title}</h1>
          <p className="text-muted-foreground">
            Finance &amp; Accounting — showroom stock.
          </p>
        </div>

        <div className="flex w-full flex-col gap-3 sm:w-auto sm:flex-row sm:items-end">
          <div className="w-full sm:w-80">
            <label className="mb-1.5 block text-sm text-muted-foreground">Branch</label>
            <Select
              value={branchKey}
              onValueChange={setBranchKey}
              disabled={loading || !selected?.available}
            >
              <SelectTrigger className="w-full bg-background">
                <SelectValue placeholder="All branches" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL_BRANCHES}>All branches</SelectItem>
                {branchOptions.map((branch) => (
                  <SelectItem key={branch} value={branch}>
                    {branch}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="w-full sm:w-80">
            <label className="mb-1.5 block text-sm text-muted-foreground">Stock type</label>
            <Select
              value={stockKey || undefined}
              onValueChange={setStockKey}
              disabled={loading || !(stocks?.length)}
            >
              <SelectTrigger className="w-full bg-background">
                <SelectValue placeholder="Select stock type…" />
              </SelectTrigger>
              <SelectContent>
                {(stocks ?? []).map((s) => (
                  <SelectItem key={s.key} value={s.key}>
                    {s.label}
                    {!s.available ? " (soon)" : ""}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>
      </div>

      {loading && !stocks && (
        <div className="flex items-center justify-center py-20 text-muted-foreground">
          <Loader2 className="mr-2 h-5 w-5 animate-spin" />
          Loading stock types…
        </div>
      )}

      {selected && (
        <StockWorkbench
          stockKey={selected.key}
          stockLabel={selected.label}
          available={selected.available}
          branchFilter={activeBranch}
          onBranchesLoaded={setDataBranches}
        />
      )}
    </div>
  );
}
