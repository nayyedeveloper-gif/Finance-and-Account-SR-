import {
  Layers,
  Box,
  Hammer,
  ShieldCheck,
  Sparkles,
  Wrench,
  Gem,
  Paintbrush,
  Barcode,
  RotateCcw,
  Zap,
  Building2,
  CalendarCheck,
  Scissors,
  Truck,
  Package,
  Coins,
  type LucideIcon,
} from "lucide-react";

export interface SectionDef {
  code: string;
  label: string;
  labelMm: string;
  icon: LucideIcon;
}

/**
 * Workshop production sections — shared across Goldsmith / POD / F&A modules.
 */
export const PRODUCTION_SECTIONS: SectionDef[] = [
  { code: "DESIGN_2D", label: "2D Design", labelMm: "၂D ဒီဇိုင်း", icon: Layers },
  { code: "DESIGN_3D", label: "3D Design", labelMm: "၃D ဒီဇိုင်း", icon: Box },
  { code: "MOLD", label: "Mold", labelMm: "မိုချော", icon: Hammer },
  { code: "GOLDSMITH", label: "Goldsmith", labelMm: "ပန်းထိမ်", icon: Hammer },
  { code: "QC", label: "Quality Control", labelMm: "QC စစ်ဆေး", icon: ShieldCheck },
  { code: "FIRST_POLISH", label: "First Polish", labelMm: "ပထမ ပိုလish", icon: Sparkles },
  { code: "BENCH", label: "Bench Setter", labelMm: "ဘက်တိုက်ဆရာ", icon: Wrench },
  { code: "SETTING", label: "Setting", labelMm: "စက်တင်", icon: Gem },
  { code: "SECOND_POLISH", label: "Second Polish", labelMm: "ဒုတိယ ပိုလish", icon: Sparkles },
  { code: "POLISH", label: "Polish", labelMm: "ပိုလish", icon: Sparkles },
  { code: "PLATING", label: "Plating", labelMm: "အရောင်တင်", icon: Paintbrush },
  { code: "COSTING_BARCODE", label: "Costing & Barcode", labelMm: "ကုန်ကျစရိတ်", icon: Barcode },
  { code: "RETURN", label: "Return", labelMm: "ပြန်လည်", icon: RotateCcw },
  { code: "REPAIR", label: "Repair", labelMm: "ပြင်ဆင်", icon: Wrench },
  { code: "LASER", label: "Laser", labelMm: "လေဆာ", icon: Zap },
  { code: "EXTERNAL_GOLDSMITH", label: "External Goldsmith", labelMm: "အပြင်ပန်းတိမ်", icon: Building2 },
  { code: "GOLD_OFFICE", label: "Gold Office", labelMm: "ရွှေရုံး", icon: Coins },
  { code: "DAILY_IN", label: "Daily In", labelMm: "နေ့စဉ်ဝင်", icon: CalendarCheck },
  { code: "MACHINE_CUT", label: "Machine Cut", labelMm: "စက်ဖြတ်", icon: Scissors },
  { code: "OUTSOURCE", label: "Outsource", labelMm: "အပြင်ပန်းထိမ် Section", icon: Truck },
];

export function sectionLabelKey(code: string): string {
  return `sectionCodes.${code}`;
}

const SECTION_ICON_MAP = Object.fromEntries(
  PRODUCTION_SECTIONS.map((s) => [s.code, s.icon]),
) as Record<string, LucideIcon>;

/** Workflow-only sections (flow engine steps, not sidebar inboxes). */
const WORKFLOW_SECTION_ICONS: Record<string, LucideIcon> = {
  POD: Package,
  ORDERS: Layers,
};

/** Icon for sidebar / nav — falls back to Layers if code not mapped. */
export function getSectionIcon(code: string): LucideIcon {
  return SECTION_ICON_MAP[code] ?? WORKFLOW_SECTION_ICONS[code] ?? Layers;
}

/** Section codes that belong to separate top-level modules. */
export const SIDEBAR_EXCLUDED_CODES = new Set(["ORDERS", "POD"]);
