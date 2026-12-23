"use client";

import { useEffect } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { DiamondAdjustmentWorkbench } from "@/modules/fa-sr/components/diamond-adjustment-workbench";
import { PlatinumAdjustmentWorkbench } from "@/modules/fa-sr/components/platinum-adjustment-workbench";
import { GoldAdjustmentWorkbench } from "@/modules/fa-sr/components/gold-adjustment-workbench";
import { cn } from "@/lib/utils";

export const ADJUSTMENT_METAL_TABS = [
  { key: "diamond", label: "Diamond" },
  { key: "platinum", label: "Platinum" },
  { key: "gold", label: "Gold" },
] as const;

export type AdjustmentMetalTab = (typeof ADJUSTMENT_METAL_TABS)[number]["key"];

function isAdjustmentMetalTab(value: string | null): value is AdjustmentMetalTab {
  return ADJUSTMENT_METAL_TABS.some((tab) => tab.key === value);
}

function useAdjustmentMetalTab(): [AdjustmentMetalTab, (metal: AdjustmentMetalTab) => void] {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const raw = searchParams.get("metal");
  const metal: AdjustmentMetalTab = isAdjustmentMetalTab(raw) ? raw : "diamond";

  useEffect(() => {
    if (raw === metal) return;
    const qs = new URLSearchParams(searchParams.toString());
    qs.set("metal", metal);
    router.replace(`${pathname}?${qs.toString()}`, { scroll: false });
  }, [metal, pathname, raw, router, searchParams]);

  const setMetal = (next: AdjustmentMetalTab) => {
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
  metal: AdjustmentMetalTab;
  onChange: (metal: AdjustmentMetalTab) => void;
}) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      {ADJUSTMENT_METAL_TABS.map((tab) => (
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

export function AdjustmentHub() {
  const [metal, setMetal] = useAdjustmentMetalTab();

  return (
    <div className="space-y-5">
      <MetalPills metal={metal} onChange={setMetal} />
      {metal === "diamond" ? <DiamondAdjustmentWorkbench key="diamond" /> : null}
      {metal === "platinum" ? <PlatinumAdjustmentWorkbench key="platinum" /> : null}
      {metal === "gold" ? <GoldAdjustmentWorkbench key="gold" /> : null}
    </div>
  );
}
