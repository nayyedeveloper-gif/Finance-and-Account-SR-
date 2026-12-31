import type {
  FaSrRepair,
  FaSrRepairChargeLine,
  FaSrRepairFinishedPayload,
  FaSrRepairInput,
  FaSrRepairJewellery,
  FaSrRepairScrapLine,
  FaSrRepairWastageLine,
} from "@/modules/fa-sr/types";

export const REPAIR_METALS: Array<{ key: FaSrRepairJewellery; label: string; title: string }> = [
  { key: "diamond", label: "Diamond", title: "စိန်ထည် ပန်းတိမ်သို့အထည်ပြင်ဆင်ခြင်း" },
  { key: "platinum", label: "Platinum", title: "ပလတ်တီနမ်အထည် ပန်းတိမ်သို့အထည်ပြင်ဆင်ခြင်း" },
  { key: "gold", label: "Gold", title: "ရွှေထည် ပန်းတိမ်သို့အထည်ပြင်ဆင်ခြင်း" },
];

export const FINISHED_TITLES: Record<FaSrRepairJewellery, string> = {
  diamond: "စိန်ထည် ပြင်ဆင်ပြီးစာရင်း",
  platinum: "ပလတ်တီနမ်အထည် ပြင်ဆင်ပြီးစာရင်း",
  gold: "ရွှေထည် ပြင်ဆင်ပြီးစာရင်း",
};

const GRAM_CHARGES: Array<{ key: string; label: string; formula?: "gram_price" }> = [
  { key: "finished_weight", label: "ပြင်ဆင်ပြီး အထည်အလေးချိန်" },
  { key: "gold_weight_diff", label: "ရွှေအလေးချိန် (ပို/လို)", formula: "gram_price" },
  { key: "waste_labour", label: "အလျော့တွက်လက်ခ" },
  { key: "mold_3d", label: "မိုလောင်း/3D" },
  { key: "laser", label: "လေဆာခ" },
  { key: "stone_value", label: "စိန်/ကျောတ်တန်ဖိုး" },
  { key: "reset_stone", label: "စိန်ပြုတ်တပ်ခ/ကျောတ်တပ်ခ" },
  { key: "color_retouch", label: "အရောင်တို့ခ" },
  { key: "color_polish", label: "အရောင်တင်ခ" },
  { key: "setting_waste", label: "Setting အလျော့", formula: "gram_price" },
  { key: "labour", label: "လက်ခ" },
];

const GOLD_CHARGES: Array<{ key: string; label: string; formula?: "gold_price" }> = [
  { key: "finished_weight", label: "ပြင်ဆင်ပြီး အထည်အလေးချိန်" },
  { key: "gold_weight_diff", label: "ရွှေအလေးချိန် (ပို/လို)", formula: "gold_price" },
  { key: "stone_setting", label: "ကျောတ်တပ်ခ" },
  { key: "laser", label: "လေဆာခ" },
  { key: "stone_price", label: "ကျောတ်ဖိုး" },
  { key: "color_polish", label: "အရောင်တင်ခ" },
];

export const WASTAGE_ROWS = [
  { key: "buff_waste", label: "ဘက်တိုက်အလျော့" },
  { key: "smith_waste", label: "ပန်းတိမ်ပြင်အလျော့" },
  { key: "setting_repair_waste", label: "Setting ပြင်အလျော့" },
];

export function todayYmd(): string {
  const d = new Date();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${d.getFullYear()}-${m}-${day}`;
}

export function round2(value: number | null | undefined): number | null {
  if (value == null || !Number.isFinite(value)) return null;
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function gramOf(kyat?: number | null, pe?: number | null, ywe?: number | null): number | null {
  if (kyat == null && pe == null && ywe == null) return null;
  return ((((ywe ?? 0) / 8) + (pe ?? 0)) / 16 + (kyat ?? 0)) * 16.329;
}

export function kyatTotal(kyat?: number | null, pe?: number | null, ywe?: number | null): number | null {
  if (kyat == null && pe == null && ywe == null) return null;
  return (((ywe ?? 0) / 8) + (pe ?? 0)) / 16 + (kyat ?? 0);
}

export function parseNum(value: string): number | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  const n = Number(trimmed.replace(/,/g, ""));
  return Number.isFinite(n) ? n : null;
}

export function formatNum(value: number | null | undefined, digits = 2): string {
  if (value == null || Number.isNaN(value)) return "";
  return new Intl.NumberFormat("en-US", { maximumFractionDigits: digits }).format(value);
}

export function emptyRegister(metal: FaSrRepairJewellery, branchId = ""): FaSrRepairInput {
  return {
    jewellery_type: metal,
    repair_type: "shop",
    branch_id: branchId,
    repair_date: todayYmd(),
    inventory_id: null,
    item_code: "",
    item_group: "",
    item_category: "",
    diamond_qty: null,
    gem_qty: null,
    diamond_carat: null,
    gem_carat: null,
    total_gram: null,
    ready_to_sale_price: null,
    ready_to_sale_gram: null,
    kyat: null,
    pe: null,
    ywe: null,
    gram: null,
    sr_voucher_no: "",
    repair_reason: "",
    due_date: "",
    seller_name: "",
    manager_name: "",
    accounts_ack: "",
  };
}

export function registerFromRepair(row: FaSrRepair): FaSrRepairInput {
  return {
    jewellery_type: row.jewellery_type,
    repair_type: row.repair_type,
    branch_id: row.branch_id,
    repair_date: row.repair_date,
    inventory_id: row.inventory_id ?? null,
    item_code: row.item_code ?? "",
    item_group: row.item_group ?? "",
    item_category: row.item_category ?? "",
    diamond_qty: row.diamond_qty ?? null,
    gem_qty: row.gem_qty ?? null,
    diamond_carat: row.diamond_carat ?? null,
    gem_carat: row.gem_carat ?? null,
    total_gram: row.total_gram ?? null,
    ready_to_sale_price: row.ready_to_sale_price ?? null,
    ready_to_sale_gram: row.ready_to_sale_gram ?? null,
    kyat: row.kyat ?? null,
    pe: row.pe ?? null,
    ywe: row.ywe ?? null,
    gram: row.gram ?? null,
    sr_voucher_no: row.sr_voucher_no ?? "",
    repair_reason: row.repair_reason ?? "",
    due_date: row.due_date ?? "",
    seller_name: row.seller_name ?? "",
    manager_name: row.manager_name ?? "",
    accounts_ack: row.accounts_ack ?? "",
  };
}

export function chargeDefs(metal: FaSrRepairJewellery) {
  return metal === "gold" ? GOLD_CHARGES : GRAM_CHARGES;
}

export function chargeLabel(metal: FaSrRepairJewellery, key: string): string {
  return chargeDefs(metal).find((row) => row.key === key)?.label ?? key;
}

export function emptyFinished(metal: FaSrRepairJewellery): FaSrRepairFinishedPayload {
  return withFinishedFormulas(metal, {
    charges: chargeDefs(metal).map((row) => ({
      key: row.key,
      gram: null,
      gram_price: null,
      amount: null,
      kyat: null,
      pe: null,
      ywe: null,
      gold_price: null,
      formula: row.formula ?? null,
    })),
    wastage: metal === "gold" ? [] : WASTAGE_ROWS.map((row) => ({ key: row.key, gram: null })),
    scrap: [
      { label: "", gram: null, kyat: null, pe: null, ywe: null },
      { label: "", gram: null, kyat: null, pe: null, ywe: null },
    ],
  });
}

export function finishedFromRepair(row: FaSrRepair): FaSrRepairFinishedPayload {
  if (!row.finished_payload?.charges?.length) return emptyFinished(row.jewellery_type);
  return withFinishedFormulas(row.jewellery_type, {
    charges: row.finished_payload.charges,
    wastage: row.finished_payload.wastage ?? [],
    scrap: row.finished_payload.scrap ?? [],
  });
}

export function withFinishedFormulas(
  metal: FaSrRepairJewellery,
  payload: FaSrRepairFinishedPayload,
): FaSrRepairFinishedPayload {
  const charges = payload.charges.map((line) => {
    const next: FaSrRepairChargeLine = {
      ...line,
      gram: line.gram ?? null,
      gram_price: round2(line.gram_price),
      amount: round2(line.amount),
      kyat: line.kyat ?? null,
      pe: line.pe ?? null,
      ywe: line.ywe ?? null,
      gold_price: round2(line.gold_price),
    };
    if (metal === "gold") {
      next.gram = gramOf(next.kyat, next.pe, next.ywe) ?? next.gram ?? null;
      const kyat = kyatTotal(next.kyat, next.pe, next.ywe);
      if (kyat != null && next.gold_price != null) {
        next.amount = round2(kyat * next.gold_price);
      } else if (next.formula === "gold_price") {
        next.amount = null;
      }
    } else if (next.gram != null && next.gram_price != null) {
      next.amount = round2(next.gram * next.gram_price);
    } else if (next.formula === "gram_price") {
      next.amount = null;
    }
    return next;
  });
  const scrap = (payload.scrap ?? []).map((line) => {
    const kyat = line.kyat ?? null;
    const pe = line.pe ?? null;
    const ywe = line.ywe ?? null;
    return {
      ...line,
      kyat,
      pe,
      ywe,
      gram: gramOf(kyat, pe, ywe) ?? line.gram ?? null,
    };
  });
  const wastage = (payload.wastage ?? []).map((line) => ({ ...line, gram: line.gram ?? null }));
  return {
    charges,
    wastage,
    scrap,
    total_charges: round2(charges.reduce((sum, line) => sum + (line.amount ?? 0), 0)),
    total_wastage: wastage.reduce((sum, line) => sum + (line.gram ?? 0), 0),
  };
}

export function wastageLabel(key: string): string {
  return WASTAGE_ROWS.find((row) => row.key === key)?.label ?? key;
}

export type { FaSrRepairChargeLine, FaSrRepairScrapLine, FaSrRepairWastageLine };
