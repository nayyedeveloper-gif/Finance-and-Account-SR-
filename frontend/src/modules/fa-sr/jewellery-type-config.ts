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

/** Purchase Voucher metal tabs (Title Case jewellery_type). */
export const PURCHASE_METAL_TABS = (
  Object.values(JEWELLERY_TYPE_CONFIG) as JewelleryTypeConfig[]
).map((c) => ({ key: c.jewelleryType, label: c.label }));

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
