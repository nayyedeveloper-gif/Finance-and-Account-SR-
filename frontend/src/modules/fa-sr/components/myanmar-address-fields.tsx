"use client";

import type { ReactNode } from "react";
import { trField } from "@/lib/i18n/i18n-store";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { cn } from "@/lib/utils";
import {
  composeAddress,
  getCitiesForTownship,
  getTownshipsForRegion,
  MYANMAR_REGIONS,
  parseAddress,
  type AddressParts,
  type NamedPlace,
} from "@/modules/fa-sr/myanmar-locations";

function Field({
  label,
  children,
  className,
}: {
  label: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("space-y-1.5", className)}>
      <Label className="text-xs text-muted-foreground">{label}</Label>
      {children}
    </div>
  );
}

/** Build searchable options with Burmese + English keywords (e.g. Mag → Magway). */
function placeOptions(
  places: readonly NamedPlace[],
  blankLabel: string,
  legacy?: { value: string; known: boolean },
) {
  const options = [
    { value: "", label: blankLabel, searchKeywords: "clear none blank" },
    ...places.map((p) => {
      const english = p.label.match(/\(([^)]+)\)/)?.[1] ?? "";
      return {
        value: p.value,
        label: p.label,
        searchKeywords: `${p.value} ${english}`.trim(),
      };
    }),
  ];
  if (legacy && legacy.value && !legacy.known) {
    options.splice(1, 0, {
      value: legacy.value,
      label: `${legacy.value} (current)`,
      searchKeywords: legacy.value,
    });
  }
  return options;
}

export function MyanmarAddressFields({
  address,
  onChange,
  disabled = false,
}: {
  address: string | null | undefined;
  onChange: (next: string | null) => void;
  disabled?: boolean;
}) {
  const parts = parseAddress(address);
  const townships = getTownshipsForRegion(parts.region);
  const cities = getCitiesForTownship(parts.township);
  const townshipKnown = !parts.township || townships.some((t) => t.value === parts.township);
  const cityKnown = !parts.city || cities.some((c) => c.value === parts.city);
  const regionKnown = !parts.region || MYANMAR_REGIONS.some((r) => r.value === parts.region);
  const composed = composeAddress(parts);

  const update = (patch: Partial<AddressParts>) => {
    onChange(composeAddress({ ...parts, ...patch }));
  };

  return (
    <fieldset disabled={disabled} className="space-y-3 border-0 p-0">
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Region / State (optional)">
          <SearchableSelect
            value={parts.region}
            placeholder={trField("Select region / state…")}
            searchPlaceholder="Search region (မြန်မာ / English)…"
            options={placeOptions(MYANMAR_REGIONS, "Select region / state…", {
              value: parts.region,
              known: regionKnown,
            })}
            onChange={(region) => {
              const nextTownships = getTownshipsForRegion(region);
              const townshipStillValid =
                !!parts.township && nextTownships.some((t) => t.value === parts.township);
              const nextTownship = townshipStillValid ? parts.township : "";
              const nextCities = getCitiesForTownship(nextTownship);
              const cityStillValid =
                !!parts.city && nextCities.some((c) => c.value === parts.city);
              update({
                region,
                township: nextTownship,
                city: cityStillValid ? parts.city : "",
              });
            }}
          />
        </Field>
        <Field label="Township (optional)">
          <SearchableSelect
            value={parts.township}
            disabled={!parts.region}
            placeholder={parts.region ? "Select township…" : "Select region first…"}
            searchPlaceholder="Search township (မြန်မာ / English)…"
            options={placeOptions(
              townships,
              parts.region ? "Select township…" : "Select region first…",
              { value: parts.township, known: townshipKnown },
            )}
            onChange={(township) => {
              const nextCities = getCitiesForTownship(township);
              const cityStillValid =
                !!parts.city && nextCities.some((c) => c.value === parts.city);
              update({
                township,
                city: cityStillValid ? parts.city : "",
              });
            }}
          />
        </Field>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="City (optional)">
          <SearchableSelect
            value={parts.city}
            disabled={!parts.township}
            placeholder={parts.township ? "Select city…" : "Select township first…"}
            searchPlaceholder="Search city (မြန်မာ / English)…"
            options={placeOptions(
              cities,
              parts.township ? "Select city…" : "Select township first…",
              { value: parts.city, known: cityKnown },
            )}
            onChange={(city) => update({ city })}
          />
        </Field>
        <Field label="Address detail (optional)">
          <Input
            value={parts.detail}
            onChange={(e) => update({ detail: e.target.value })}
            placeholder={trField("Street, building, ward…")}
          />
        </Field>
      </div>
      {composed ? (
        <p className="text-[11px] text-muted-foreground">
          Address column: <span className="text-foreground">{composed}</span>
        </p>
      ) : (
        <p className="text-[11px] text-muted-foreground">
          Region → Township → City cascade. Type to search in Burmese or English.
        </p>
      )}
    </fieldset>
  );
}
