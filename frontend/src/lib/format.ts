/** Local-timezone YYYY-MM-DD (toISOString() shifts the day in UTC+X zones). */
export function localYmd(d: Date = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/**
 * Calendar YYYY-MM-DD for a stored date.
 * `YYYY-MM-DD` is kept as written. A zoned ISO datetime (Laravel `date` cast
 * emits UTC, so Yangon midnight is the previous evening) uses the local day
 * so the value saved back is the same calendar date.
 */
export function calendarYmd(value: string | null | undefined): string {
  if (!value) return "";
  const s = String(value).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const naive = /^(\d{4}-\d{2}-\d{2})[ T]00:00:00(?:\.\d+)?$/.exec(s);
  if (naive) return naive[1];
  const d = new Date(s);
  if (isNaN(d.getTime())) {
    const m = /^(\d{4}-\d{2}-\d{2})/.exec(s);
    return m ? m[1] : "";
  }
  return localYmd(d);
}

export function formatDate(value: string | null | undefined): string {
  if (!value) return "—";
  const ymd = calendarYmd(value);
  if (!ymd) return value;
  const [y, m, d] = ymd.split("-");
  return `${d}/${m}/${y}`;
}

export function formatDateTime(value: string | null | undefined): string {
  if (!value) return "—";
  const d = new Date(value);
  if (isNaN(d.getTime())) return value;
  return d.toLocaleString("en-GB", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

/**
 * Convert a YYYY-MM-DD string (ISO date, the value stored in state / sent to
 * the backend) into the DD/MM/YYYY display format used by date inputs.
 * Returns "" for empty/invalid input.
 */
export function ymdToDmy(ymd: string | null | undefined): string {
  if (!ymd) return "";
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(ymd);
  if (!m) return "";
  return `${m[3]}/${m[2]}/${m[1]}`;
}

/**
 * Parse a DD/MM/YYYY (or D/M/YYYY) display string back into a YYYY-MM-DD
 * ISO date. Returns "" when the input is empty or cannot be parsed.
 */
export function dmyToYmd(dmy: string | null | undefined): string {
  if (!dmy) return "";
  const trimmed = String(dmy).trim();
  if (!trimmed) return "";
  // Already YYYY-MM-DD? pass through.
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed;
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(trimmed);
  if (!m) return "";
  const dd = m[1].padStart(2, "0");
  const mm = m[2].padStart(2, "0");
  const yyyy = m[3];
  return `${yyyy}-${mm}-${dd}`;
}
