export type DensityOptionRow = {
  name: string;
  prefix: string;
};

export function densityOptionLabel(row: DensityOptionRow): string {
  const name = row.name.trim();
  const prefix = (row.prefix ?? "").trim();
  return prefix ? `${name} (${prefix})` : name;
}

/** Closed-dropdown value. Legacy gold vouchers stored the prefix; map it when only one density uses that prefix. */
export function densitySelectValue(
  current: string,
  rows: DensityOptionRow[] | null | undefined,
): string {
  if (!current) return "";
  if ((rows ?? []).some((row) => row.name === current)) return current;
  const matches = (rows ?? []).filter((row) => row.prefix === current);
  if (matches.length === 1) return matches[0].name;
  return current;
}

export function densityDisplayValue(
  current: string | null | undefined,
  rows: DensityOptionRow[] | null | undefined,
): string | null {
  if (!current) return null;
  const selected = densitySelectValue(current, rows);
  const match = (rows ?? []).find((row) => row.name === selected);
  return match ? densityOptionLabel(match) : current;
}

/** Prefix used by the gold density-price formula. A stored density name wins over a leftover prefix. */
export function densityPrefixFor(
  stored: string | null | undefined,
  storedPrefix: string | null | undefined,
  rows: DensityOptionRow[] | null | undefined,
): string | null {
  const value = stored?.trim() ?? "";
  if (value) {
    const byName = (rows ?? []).find((row) => row.name === value);
    if (byName?.prefix) return byName.prefix;
    if ((rows ?? []).some((row) => row.prefix === value)) return value;
  }
  const prefix = storedPrefix?.trim() ?? "";
  if (prefix) return prefix;
  return value || null;
}

export function densitySelectOptions(
  rows: DensityOptionRow[] | null | undefined,
  current: string,
) {
  const options: { value: string; label: string; searchKeywords: string }[] = [
    { value: "", label: "—", searchKeywords: "clear none blank" },
  ];
  const seen = new Set<string>();
  for (const row of rows ?? []) {
    const name = row.name?.trim();
    if (!name || seen.has(name)) continue;
    seen.add(name);
    options.push({
      value: name,
      label: densityOptionLabel(row),
      searchKeywords: `${name} ${row.prefix ?? ""}`.trim(),
    });
  }
  const selectValue = densitySelectValue(current, rows);
  if (current && selectValue === current && !seen.has(current)) {
    options.splice(1, 0, {
      value: current,
      label: `${current} (current)`,
      searchKeywords: current,
    });
  }
  return options;
}
