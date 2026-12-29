"use client";

import { useEffect } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { DiamondInventoryWorkbench } from "@/modules/fa-sr/components/diamond-inventory-workbench";
import { PlatinumInventoryWorkbench } from "@/modules/fa-sr/components/platinum-inventory-workbench";
import { GoldInventoryWorkbench } from "@/modules/fa-sr/components/gold-inventory-workbench";
import { GoldAcInventoryWorkbench } from "@/modules/fa-sr/components/gold-ac-inventory-workbench";
import { DiamondTransferHistoryWorkbench } from "@/modules/fa-sr/components/diamond-transfer-history-workbench";
import { PlatinumTransferHistoryWorkbench } from "@/modules/fa-sr/components/platinum-transfer-history-workbench";
import { GoldTransferHistoryWorkbench } from "@/modules/fa-sr/components/gold-transfer-history-workbench";
import { GoldAcTransferHistoryWorkbench } from "@/modules/fa-sr/components/gold-ac-transfer-history-workbench";
import { GoldNkInventoryWorkbench } from "@/modules/fa-sr/components/gold-nk-inventory-workbench";
import { GoldNkTransferHistoryWorkbench } from "@/modules/fa-sr/components/gold-nk-transfer-history-workbench";
import { AccessoriesStockWorkbench } from "@/modules/fa-sr/components/accessories-stock-workbench";
import { AccessoriesTransferHistoryWorkbench } from "@/modules/fa-sr/components/accessories-transfer-history-workbench";
import { cn } from "@/lib/utils";

export const STOCK_METAL_TABS = [
  { key: "diamond", label: "Diamond" },
  { key: "platinum", label: "Platinum" },
  { key: "gold", label: "Gold" },
  { key: "gold-ac", label: "AC Gold" },
  { key: "gold-nk", label: "Shan Shan NK" },
  { key: "accessories", label: "Accessories" },
] as const;

export type StockMetalTab = (typeof STOCK_METAL_TABS)[number]["key"];

function isStockMetalTab(value: string | null): value is StockMetalTab {
  return STOCK_METAL_TABS.some((tab) => tab.key === value);
}

function useStockMetalTab(): [StockMetalTab, (metal: StockMetalTab) => void] {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const raw = searchParams.get("metal");
  const metal: StockMetalTab = isStockMetalTab(raw) ? raw : "diamond";

  useEffect(() => {
    if (raw === metal) return;
    const qs = new URLSearchParams(searchParams.toString());
    qs.set("metal", metal);
    router.replace(`${pathname}?${qs.toString()}`, { scroll: false });
  }, [metal, pathname, raw, router, searchParams]);

  const setMetal = (next: StockMetalTab) => {
    const qs = new URLSearchParams(searchParams.toString());
    qs.set("metal", next);
    router.replace(`${pathname}?${qs.toString()}`, { scroll: false });
  };

  return [metal, setMetal];
}

function MetalPills({
  metal,
  onChange,
}: {
  metal: StockMetalTab;
  onChange: (metal: StockMetalTab) => void;
}) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      {STOCK_METAL_TABS.map((tab) => (
        <button
          key={tab.key}
          type="button"
          onClick={() => onChange(tab.key)}
          className={cn(
            "flex items-center gap-2 rounded-full border px-4 py-1.5 text-sm font-medium transition-colors",
            metal === tab.key
              ? "border-primary bg-primary/10 text-primary"
              : "border-border/70 text-muted-foreground hover:bg-muted/50",
          )}
        >
          {tab.label}
        </button>
      ))}
    </div>
  );
}

export function StockInventoryHub() {
  const [metal, setMetal] = useStockMetalTab();

  return (
    <div className="space-y-5">
      <MetalPills metal={metal} onChange={setMetal} />
      {metal === "diamond" ? <DiamondInventoryWorkbench key="diamond" /> : null}
      {metal === "platinum" ? <PlatinumInventoryWorkbench key="platinum" /> : null}
      {metal === "gold" ? <GoldInventoryWorkbench key="gold" /> : null}
      {metal === "gold-ac" ? <GoldAcInventoryWorkbench key="gold-ac" /> : null}
      {metal === "gold-nk" ? <GoldNkInventoryWorkbench key="gold-nk" /> : null}
      {metal === "accessories" ? <AccessoriesStockWorkbench key="accessories" /> : null}
    </div>
  );
}

export function TransferHistoryHub() {
  const [metal, setMetal] = useStockMetalTab();

  return (
    <div className="space-y-5">
      <MetalPills metal={metal} onChange={setMetal} />
      {metal === "diamond" ? <DiamondTransferHistoryWorkbench key="diamond" /> : null}
      {metal === "platinum" ? <PlatinumTransferHistoryWorkbench key="platinum" /> : null}
      {metal === "gold" ? <GoldTransferHistoryWorkbench key="gold" /> : null}
      {metal === "gold-ac" ? <GoldAcTransferHistoryWorkbench key="gold-ac" /> : null}
      {metal === "gold-nk" ? <GoldNkTransferHistoryWorkbench key="gold-nk" /> : null}
      {metal === "accessories" ? <AccessoriesTransferHistoryWorkbench key="accessories" /> : null}
    </div>
  );
}
