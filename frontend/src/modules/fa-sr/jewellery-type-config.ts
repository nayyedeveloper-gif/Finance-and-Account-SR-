/**
 * Single frontend registry for jewellery metals — mirrors backend StockTypes
 * jewelleryMetals(). Keyed by lowercase metal_type (Sale Invoice). Extensible.
 */

export type JewelleryMetalKey = "diamond" | "platinum" | "gold";

export type JewelleryPrimaryUnit = "amount" | "gram";

export interface JewelleryTypeConfig {
  key: JewelleryMetalKey;
  label: string;
  /** Purchase Voucher jewellery_type (Title Case). */
  jewelleryType: "Diamond" | "Platinum" | "Gold";
  primaryUnit: JewelleryPrimaryUnit;
  /**
   * Report-3 closing balance is valued as weight × an editable unit rate
   * (Platinum: 1 Gram Price). Future weight-priced metals reuse the same toolbar control.
   */
  hasEditableUnitRate?: boolean;
  /** Sale revenue COA id (informational; ledger uses backend registry). */
  saleCoaId: string;
  saleCoaName: string;
}

export const JEWELLERY_TYPE_CONFIG: Record<JewelleryMetalKey, JewelleryTypeConfig> = {
  diamond: {
    key: "diamond",
    label: "Diamond",
    jewelleryType: "Diamond",
    primaryUnit: "amount",
    saleCoaId: "4001",
    saleCoaName: "Sale - Diamond (F.G)",
  },
  platinum: {
    key: "platinum",
    label: "Platinum",
    jewelleryType: "Platinum",
    primaryUnit: "gram",
    hasEditableUnitRate: true,
    saleCoaId: "4003",
    saleCoaName: "Sale - PT",
  },
  gold: {
    key: "gold",
    label: "Gold",
    jewelleryType: "Gold",
    primaryUnit: "gram",
    saleCoaId: "4004",
    saleCoaName: "Sale - Gold (AC)",
  },
};

/** Sale Invoice metal tabs (lowercase keys). */
export const INVOICE_METAL_TABS: Array<{
  key: JewelleryMetalKey | "gold-nk" | "gold-ac";
  label: string;
}> = [
  ...(Object.values(JEWELLERY_TYPE_CONFIG) as JewelleryTypeConfig[]).map((c) => ({
    key: c.key,
    label: c.label,
  })),
  { key: "gold-ac", label: "AC Gold" },
  { key: "gold-nk", label: "Shan Shan NK" },
];

/** Gold, Shan Shan NK, and AC Gold invoices share the Gold item-block format. */
export function isGoldSaleMetal(metal: string | null | undefined): boolean {
  return metal === "gold" || metal === "gold-nk" || metal === "gold-ac";
}

export function invoiceMetalLabel(metal: string | null | undefined): string {
  if (metal === "gold-nk") return "Shan Shan NK";
  if (metal === "gold-ac") return "AC Gold";
  return jewelleryLabel(metal);
}

/** Sale Advance category pills — same order as Sales Invoice metal tabs. */
export const SALE_ADVANCE_JEWELLERY_TYPES = INVOICE_METAL_TABS;

export const SALE_ADVANCE_CATEGORY_BADGE: Record<string, string> = {
  diamond: "bg-blue-500/15 text-blue-600 dark:text-blue-400",
  platinum: "bg-violet-500/15 text-violet-600 dark:text-violet-400",
  gold: "bg-amber-500/15 text-amber-600 dark:text-amber-400",
  "gold-ac": "bg-yellow-500/15 text-yellow-700 dark:text-yellow-400",
  "gold-nk": "bg-orange-500/15 text-orange-600 dark:text-orange-400",
};

export function saleAdvanceJewelleryLabel(type: string | null | undefined): string {
  const match = SALE_ADVANCE_JEWELLERY_TYPES.find((tab) => tab.key === type);
  return match?.label ?? invoiceMetalLabel(type);
}

export type PurchaseJewelleryType = JewelleryTypeConfig["jewelleryType"] | "AC Gold" | "Shan Shan NK";

/** Purchase Voucher metal tabs — same order as Sales Invoice. */
export const PURCHASE_METAL_TABS: Array<{ key: PurchaseJewelleryType; label: string }> = [
  ...(Object.values(JEWELLERY_TYPE_CONFIG) as JewelleryTypeConfig[]).map((c) => ({
    key: c.jewelleryType,
    label: c.label,
  })),
  { key: "AC Gold", label: "AC Gold" },
  { key: "Shan Shan NK", label: "Shan Shan NK" },
];

/** Gold, AC Gold, and Shan Shan NK purchase vouchers share the Gold sheet format. */
export function isGoldPurchaseJewellery(type: string | null | undefined): boolean {
  return type === "Gold" || type === "AC Gold" || type === "Shan Shan NK";
}

/** Sale Invoice metal_type for a Purchase Voucher jewellery_type. */
export function purchaseJewelleryToInvoiceMetal(
  type: string | null | undefined,
): "diamond" | "platinum" | "gold" | "gold-ac" | "gold-nk" {
  if (type === "AC Gold" || type === "gold-ac") return "gold-ac";
  if (type === "Shan Shan NK" || type === "gold-nk") return "gold-nk";
  const key = (type ?? "").trim().toLowerCase();
  if (key === "platinum" || key === "gold" || key === "diamond") return key;
  return "diamond";
}

export function toMetalKey(
  metalOrJewellery: string | null | undefined,
): JewelleryMetalKey | null {
  const key = (metalOrJewellery ?? "").trim().toLowerCase();
  return key in JEWELLERY_TYPE_CONFIG ? (key as JewelleryMetalKey) : null;
}

export function toJewelleryType(
  metalOrJewellery: string | null | undefined,
): JewelleryTypeConfig["jewelleryType"] | null {
  const cfg = jewelleryConfig(metalOrJewellery);
  return cfg?.jewelleryType ?? null;
}

export function jewelleryConfig(
  metalOrJewellery: string | null | undefined,
): JewelleryTypeConfig | null {
  const key = toMetalKey(metalOrJewellery);
  return key ? JEWELLERY_TYPE_CONFIG[key] : null;
}

export function jewelleryLabel(metalOrJewellery: string | null | undefined): string {
  return jewelleryConfig(metalOrJewellery)?.label ?? String(metalOrJewellery ?? "");
}
