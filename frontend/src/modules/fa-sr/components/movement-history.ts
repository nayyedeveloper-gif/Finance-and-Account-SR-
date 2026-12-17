import type { FaSrStockMovement } from "@/modules/fa-sr/types";

export type HistoryEventKind = "purchase" | "sale" | "transfer" | "adjustment" | "other";

export interface HistoryEvent {
  key: string;
  id: string;
  kind: HistoryEventKind;
  label: string;
  branch?: string | null;
  fromBranch?: string | null;
  toBranch?: string | null;
  date?: string | null;
  createdAt?: string | null;
  qty?: number | null;
  reference?: string | null;
  notes?: string | null;
}

export type HistoryStatus = "sold" | "transferred" | "in_stock";

export interface HistorySummary {
  status: HistoryStatus;
  lastBranch: string | null;
}

export const HISTORY_KIND_STYLES: Record<HistoryEventKind, { badge: string; dot: string }> = {
  purchase: { badge: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300", dot: "bg-emerald-500" },
  sale: { badge: "bg-red-500/15 text-red-700 dark:text-red-300", dot: "bg-red-500" },
  transfer: { badge: "bg-blue-600/15 text-blue-700 dark:text-blue-300", dot: "bg-blue-500" },
  adjustment: { badge: "bg-violet-500/15 text-violet-700 dark:text-violet-300", dot: "bg-violet-500" },
  other: { badge: "bg-muted text-muted-foreground", dot: "bg-muted-foreground" },
};

export function metaString(
  meta: Record<string, unknown> | null | undefined,
  key: string,
): string | null {
  const value = meta?.[key];
  return typeof value === "string" && value.trim() ? value : null;
}

export function historyKind(movementType: string): HistoryEventKind {
  if (movementType === "purchase" || movementType === "opening_balance") return "purchase";
  if (movementType === "sale") return "sale";
  if (movementType === "transfer_out" || movementType === "transfer_in") return "transfer";
  if (movementType === "adjustment") return "adjustment";
  return "other";
}

export function movementTypeLabel(movement: FaSrStockMovement): string {
  const label = movement.movement_type.replaceAll("_", " ");
  const outType = movement.meta?.out_type;
  if (movement.movement_type === "sale" && typeof outType === "string" && outType.trim()) {
    return `${label} — ${outType}`;
  }
  const destination = movement.meta?.destination_branch;
  if (movement.movement_type === "transfer_out" && typeof destination === "string" && destination.trim()) {
    return `${label} → ${destination}`;
  }
  const source = movement.meta?.source_branch;
  if (movement.movement_type === "transfer_in" && typeof source === "string" && source.trim()) {
    return `${label} ← ${source}`;
  }
  return label;
}

function laterMovement(
  a?: FaSrStockMovement | null,
  b?: FaSrStockMovement | null,
): FaSrStockMovement | null {
  if (!a) return b ?? null;
  if (!b) return a;
  const cmp =
    String(a.movement_date ?? "").localeCompare(String(b.movement_date ?? "")) ||
    String(a.created_at ?? "").localeCompare(String(b.created_at ?? "")) ||
    String(a.id).localeCompare(String(b.id));
  return cmp <= 0 ? b : a;
}

/** Ascending timeline: event_date → created_at → id (newest ends up at the bottom). */
export function sortHistoryEvents(events: HistoryEvent[]): HistoryEvent[] {
  return [...events].sort(
    (a, b) =>
      String(a.date ?? "").localeCompare(String(b.date ?? "")) ||
      String(a.createdAt ?? "").localeCompare(String(b.createdAt ?? "")) ||
      String(a.id).localeCompare(String(b.id)),
  );
}

export function buildHistoryEvents(
  movements: FaSrStockMovement[],
  labels: {
    purchase: string;
    out: (type: string) => string;
    adjustment: string;
    transfer: string;
  },
): HistoryEvent[] {
  const pairs = new Map<string, { out?: FaSrStockMovement; in?: FaSrStockMovement }>();
  const singles: FaSrStockMovement[] = [];

  for (const m of movements) {
    const isTransfer = m.movement_type === "transfer_out" || m.movement_type === "transfer_in";
    if (isTransfer && m.transfer_group) {
      const pair = pairs.get(m.transfer_group) ?? {};
      if (m.movement_type === "transfer_out") pair.out = m;
      else pair.in = m;
      pairs.set(m.transfer_group, pair);
    } else {
      singles.push(m);
    }
  }

  const events: HistoryEvent[] = singles.map((m) => {
    const kind = historyKind(m.movement_type);
    const label =
      kind === "purchase"
        ? labels.purchase
        : kind === "sale"
          ? labels.out(metaString(m.meta, "out_type") ?? "Sale")
          : kind === "adjustment"
            ? labels.adjustment
            : movementTypeLabel(m);
    return {
      key: m.id,
      id: m.id,
      kind,
      label,
      branch: m.branch ?? null,
      date: m.movement_date ?? null,
      createdAt: m.created_at ?? null,
      qty: m.quantity ?? null,
      reference: m.reference_no ?? null,
      notes: m.notes ?? null,
    };
  });

  for (const { out, in: inn } of pairs.values()) {
    const from = out?.branch ?? metaString(inn?.meta, "source_branch");
    const to = inn?.branch ?? metaString(out?.meta, "destination_branch");
    const primary = laterMovement(out, inn) ?? out ?? inn;
    const sortId = laterMovement(out, inn)?.id ?? out?.id ?? inn?.id ?? `transfer-${Math.random()}`;
    events.push({
      key: `transfer-${out?.id ?? inn?.id}`,
      id: sortId,
      kind: "transfer",
      label: labels.transfer,
      fromBranch: from ?? null,
      toBranch: to ?? null,
      date: primary?.movement_date ?? null,
      createdAt: primary?.created_at ?? null,
      qty: primary?.quantity ?? null,
      reference: primary?.reference_no ?? null,
      notes: primary?.notes ?? null,
    });
  }

  return sortHistoryEvents(events);
}

/**
 * CURRENT STATUS + Last Branch from the newest timeline event.
 * Sale always wins over Transferred; Transferred only when the latest event is a branch transfer.
 */
export function deriveHistorySummary(events: HistoryEvent[]): HistorySummary {
  if (events.length === 0) {
    return { status: "in_stock", lastBranch: null };
  }

  const latest = events[events.length - 1];

  if (latest.kind === "sale") {
    return {
      status: "sold",
      lastBranch: latest.branch?.trim() || null,
    };
  }

  if (latest.kind === "transfer") {
    // Latest is a transfer ⇒ no subsequent return/sale on the timeline.
    return {
      status: "transferred",
      lastBranch: latest.toBranch?.trim() || latest.branch?.trim() || null,
    };
  }

  return {
    status: "in_stock",
    lastBranch:
      latest.branch?.trim() ||
      latest.toBranch?.trim() ||
      null,
  };
}

function yangonParts(date: Date): { h: number; m: number; s: number; timeLabel: string } {
  const fmt = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Yangon",
    hour: "numeric",
    minute: "2-digit",
    second: "2-digit",
    hour12: true,
  });
  const parts = fmt.formatToParts(date);
  const get = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((p) => p.type === type)?.value ?? "";
  const hour12 = Number(get("hour") || "0");
  const minute = Number(get("minute") || "0");
  const second = Number(get("second") || "0");
  const dayPeriod = get("dayPeriod").toUpperCase();
  let h24 = hour12 % 12;
  if (dayPeriod.startsWith("P")) h24 += 12;
  if (dayPeriod.startsWith("A") && hour12 === 12) h24 = 0;

  const hh = String(hour12).padStart(2, "0");
  const mm = String(minute).padStart(2, "0");
  return {
    h: h24,
    m: minute,
    s: second,
    timeLabel: `${hh}:${mm} ${dayPeriod}`,
  };
}

function isLegacyMidnight(createdAt: string): boolean {
  const d = new Date(createdAt);
  if (Number.isNaN(d.getTime())) return true;
  const y = yangonParts(d);
  if (y.h === 0 && y.m === 0 && y.s === 0) return true;
  // Common Excel/import stamp: exact UTC midnight.
  if (d.getUTCHours() === 0 && d.getUTCMinutes() === 0 && d.getUTCSeconds() === 0) {
    return true;
  }
  return false;
}

/** Date (+ optional Asia/Yangon time). Legacy midnight imports fall back to date-only. */
export function formatHistoryDateTime(
  date: string | null | undefined,
  createdAt: string | null | undefined,
): { dateLabel: string; timeLabel: string | null } {
  const dateLabel = date?.trim() || "—";
  if (!createdAt?.trim()) return { dateLabel, timeLabel: null };
  if (isLegacyMidnight(createdAt)) return { dateLabel, timeLabel: null };
  const d = new Date(createdAt);
  if (Number.isNaN(d.getTime())) return { dateLabel, timeLabel: null };
  return { dateLabel, timeLabel: yangonParts(d).timeLabel };
}
