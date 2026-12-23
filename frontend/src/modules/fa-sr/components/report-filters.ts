export const REPORT_FILTER_INPUT =
  "h-9 rounded-md border border-input bg-card px-3 text-sm shadow-sm dark:bg-input/30";

export const REPORT_DATE_PRESETS = [
  { key: "today", label: "Today" },
  { key: "yesterday", label: "Yesterday" },
  { key: "last_7_days", label: "Last 7 Days" },
  { key: "this_month", label: "This Month" },
  { key: "last_month", label: "Last Month" },
  { key: "this_year", label: "This Year" },
] as const;

export type ReportDatePresetKey = (typeof REPORT_DATE_PRESETS)[number]["key"];

/** Calendar date in Asia/Yangon (YYYY-MM-DD). */
export function yangonIsoDate(d = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Yangon",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(d);
}

/** Parse YYYY-MM-DD as a Yangon calendar day (noon UTC avoids DST edge cases). */
function parseIsoDate(iso: string): Date {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, (m || 1) - 1, d || 1, 6, 0, 0));
}

function addDaysIso(iso: string, days: number): string {
  const d = parseIsoDate(iso);
  d.setUTCDate(d.getUTCDate() + days);
  return yangonIsoDate(d);
}

export function rangeForPreset(key: ReportDatePresetKey): { from: string; to: string } {
  const today = yangonIsoDate();
  if (key === "today") return { from: today, to: today };
  if (key === "yesterday") {
    const y = addDaysIso(today, -1);
    return { from: y, to: y };
  }
  if (key === "last_7_days") return { from: addDaysIso(today, -6), to: today };
  if (key === "this_month") {
    const [y, m] = today.split("-");
    return { from: `${y}-${m}-01`, to: today };
  }
  if (key === "last_month") {
    const base = parseIsoDate(today);
    const firstThisMonth = new Date(Date.UTC(base.getUTCFullYear(), base.getUTCMonth(), 1, 6));
    const lastPrev = new Date(firstThisMonth);
    lastPrev.setUTCDate(0);
    const firstPrev = new Date(Date.UTC(lastPrev.getUTCFullYear(), lastPrev.getUTCMonth(), 1, 6));
    return { from: yangonIsoDate(firstPrev), to: yangonIsoDate(lastPrev) };
  }
  const [y] = today.split("-");
  return { from: `${y}-01-01`, to: today };
}

export function isValidIsoDate(v: string | null | undefined): v is string {
  return !!v && /^\d{4}-\d{2}-\d{2}$/.test(v);
}

export function isDatePresetKey(v: string | null | undefined): v is ReportDatePresetKey {
  return REPORT_DATE_PRESETS.some((p) => p.key === v);
}
