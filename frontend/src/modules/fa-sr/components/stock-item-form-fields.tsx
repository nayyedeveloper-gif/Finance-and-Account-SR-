"use client";

import type { ReactNode } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { NativeSelect } from "@/components/ui/native-select";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { cn } from "@/lib/utils";
import type { StockItem, StockItemInput } from "@/modules/fa-sr/types";
import {
  composeAddress,
  getCitiesForTownship,
  getTownshipsForRegion,
  MYANMAR_REGIONS,
  parseAddress,
  type AddressParts,
  type NamedPlace,
} from "@/modules/fa-sr/myanmar-locations";

const DIAMOND_NEW_RETURN = ["Diamond New", "Diamond Return"] as const;
const PLATINUM_NEW_RETURN = ["Platinum New", "Platinum Return"] as const;
const GOLD_NEW_RETURN = ["Gold New", "Gold Return"] as const;
const GOLD_SUPPLIER_OPTIONS = ["Purchase Supplier", "Internal Goldsmith"] as const;
const STONE_TYPES = ["Diamond", "Gem"] as const;
const GENDER_WEAR_OPTIONS = [
  { value: "ကျားဝတ်", label: "ကျားဝတ်" },
  { value: "မဝတ်", label: "မဝတ်" },
  { value: "-", label: "Unspecified" },
] as const;

const DIAMOND_BRANCHES = [
  { label: "Internal Purchase - DiamondSmith", prefix: "Inter Pur;DS" },
  { label: "Internal Purchase- Shop-1", prefix: "Inter Pur;Shop-1" },
] as const;

const PLATINUM_BRANCHES = [
  { label: "Internal Purchase - Diamond Smith", prefix: "Inter Pur;DS" },
] as const;

const GOLD_BRANCHES = [
  { label: "Internal Purchase - Gold Smith", prefix: "Inter Pur;GS" },
] as const;

/** Jewellery item categories (shared across Diamond / Gold / Platinum). */
const ITEM_CATEGORY_OPTIONS = [
  { value: "လက်စွပ်", label: "လက်စွပ် (Ring)", searchKeywords: "ring lat swun" },
  { value: "လက်ကောက်", label: "လက်ကောက် (Bracelet)", searchKeywords: "bracelet bangle lat kauk" },
  { value: "ဆွဲကြိုး", label: "ဆွဲကြိုး (Necklace / Chain)", searchKeywords: "necklace chain swe kyo" },
  { value: "နားကပ်", label: "နားကပ် (Earring)", searchKeywords: "earring na kat" },
  { value: "ဆွဲသီး", label: "ဆွဲသီး (Pendant)", searchKeywords: "pendant swe thee" },
  { value: "ပင်ထိုး", label: "ပင်ထိုး (Brooch / Pin)", searchKeywords: "brooch pin pin htoe" },
  { value: "နာရီ", label: "နာရီ (Watch)", searchKeywords: "watch na yi" },
  { value: "ချိန်သီး", label: "ချိန်သီး (Anklet)", searchKeywords: "anklet chain thee" },
  { value: "ဆံထိုး", label: "ဆံထိုး (Hairpin)", searchKeywords: "hairpin san htoe" },
  { value: "အခြား", label: "အခြား (Other)", searchKeywords: "other misc" },
] as const;

/** Known branch labels for filter dropdowns (per stock type). */
export function getStockBranchLabels(stockKey: string): string[] {
  if (stockKey === "platinum") return PLATINUM_BRANCHES.map((b) => b.label);
  if (stockKey === "gold" || stockKey === "gold_shan_shan") {
    return GOLD_BRANCHES.map((b) => b.label);
  }
  if (stockKey === "diamond") return DIAMOND_BRANCHES.map((b) => b.label);
  return [];
}

const NUMBER_NO_SPIN =
  "[appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none";

function asText(value: unknown): string {
  return value == null ? "" : String(value);
}

function n(value: unknown): number {
  const num = Number(value);
  return Number.isFinite(num) ? num : 0;
}

/** Customer / sale details only apply when Inventory Out is exactly 1. */
function isInventorySold(form: StockItemInput): boolean {
  return n(form.inventory_out) === 1;
}

function clearCustomerDetails(form: StockItemInput): StockItemInput {
  return {
    ...form,
    sale_date: null,
    voucher_no: "-",
    customer_name: "-",
    nrc_no: "-",
    phone_number: "-",
    address: "-",
    transaction_type: "-",
    sale_prefix: "-",
    sale_name: "-",
    on_off: "-",
    change_percent: null,
    return_percent: null,
    ready_to_sale_amount: null,
    amount_different: null,
    discount: null,
    sale_note: "-",
    old_new: "-",
  };
}

const ON_OFF_OPTIONS = [
  { value: "On", label: "On" },
  { value: "Off", label: "Off" },
] as const;

const OLD_NEW_OPTIONS = [
  { value: "Old", label: "Old" },
  { value: "New", label: "New" },
] as const;

/**
 * When Inventory Out = 1 (sold), Closing Qty / Amount must be zero balance.
 * Otherwise: Opening + Purchase − Inventory Out; amount from ready/original price.
 */
export function withDiamondLedger(form: StockItemInput): StockItemInput {
  if (n(form.inventory_out) === 1) {
    return {
      ...form,
      closing_qty: 0,
      closing_amount: 0,
    };
  }
  const closingQty = n(form.opening) + n(form.purchase) - n(form.inventory_out);
  const unit = n(form.ready_to_sale_price) || n(form.original_price);
  return {
    ...form,
    closing_qty: closingQty,
    closing_amount: closingQty * unit,
  };
}

/** Gold / Platinum: Inventory Out = 1 → Closing Qty / Gram / Amount = 0. */
export function withSoldClosingBalance(form: StockItemInput): StockItemInput {
  if (n(form.inventory_out) !== 1) return form;
  return {
    ...form,
    closing_qty: 0,
    closing_gram: 0,
    closing_amount: 0,
  };
}

function SectionCard({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <section className="rounded-lg border bg-card/40 p-4 shadow-sm">
      <h3 className="mb-3 text-xs font-semibold tracking-wide text-muted-foreground uppercase">
        {title}
      </h3>
      <div className="space-y-3">{children}</div>
    </section>
  );
}

function Field({
  label,
  children,
  className,
  muted,
}: {
  label: string;
  children: ReactNode;
  className?: string;
  muted?: boolean;
}) {
  return (
    <div className={cn("space-y-1.5", muted && "opacity-45", className)}>
      <Label className="text-xs text-muted-foreground">{label}</Label>
      {children}
    </div>
  );
}

function SegmentedPills({
  name,
  options,
  value,
  onChange,
}: {
  name: string;
  options: readonly { value: string; label: string }[] | readonly string[];
  value: string | null | undefined;
  onChange: (next: string) => void;
}) {
  const normalized = options.map((opt) =>
    typeof opt === "string" ? { value: opt, label: opt } : opt,
  );

  return (
    <div className="flex flex-wrap gap-1.5 rounded-md border bg-muted/30 p-1">
      {normalized.map((option) => {
        const active = (value ?? "") === option.value;
        const id = `${name}-${option.value.replace(/\s+/g, "-").toLowerCase() || "none"}`;
        return (
          <button
            key={option.value}
            id={id}
            type="button"
            onClick={() => onChange(option.value)}
            className={cn(
              "rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors",
              active
                ? "bg-primary text-primary-foreground shadow-sm"
                : "text-muted-foreground hover:bg-background hover:text-foreground",
            )}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}

function TextInput({
  value,
  onChange,
  readOnly,
  required,
  placeholder,
}: {
  value: string;
  onChange?: (v: string) => void;
  readOnly?: boolean;
  required?: boolean;
  placeholder?: string;
}) {
  return (
    <Input
      value={value}
      readOnly={readOnly}
      required={required}
      placeholder={placeholder}
      onChange={onChange ? (e) => onChange(e.target.value) : undefined}
      className={cn(readOnly && "bg-muted")}
    />
  );
}

function DateInput({
  value,
  onChange,
  readOnly,
}: {
  value: string;
  onChange?: (v: string) => void;
  readOnly?: boolean;
}) {
  return (
    <Input
      type="date"
      value={value.slice(0, 10)}
      readOnly={readOnly}
      onChange={onChange && !readOnly ? (e) => onChange(e.target.value) : undefined}
      className={cn(readOnly && "bg-muted")}
    />
  );
}

function NumberInput({
  value,
  onChange,
  readOnly,
  suffix,
}: {
  value: string;
  onChange?: (v: string) => void;
  readOnly?: boolean;
  suffix?: string;
}) {
  return (
    <div className="relative">
      <Input
        type="number"
        step="any"
        value={value}
        readOnly={readOnly}
        onChange={onChange ? (e) => onChange(e.target.value) : undefined}
        className={cn(NUMBER_NO_SPIN, readOnly && "bg-muted", suffix && "pr-10")}
      />
      {suffix ? (
        <span className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-xs text-muted-foreground">
          {suffix}
        </span>
      ) : null}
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

function AddressFields({
  address,
  onChange,
}: {
  address: string | null | undefined;
  onChange: (next: string | null) => void;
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
    <div className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Region / State (optional)">
          <SearchableSelect
            value={parts.region}
            placeholder="Select region / state…"
            searchPlaceholder="Search region (မြန်မာ / English)…"
            options={placeOptions(
              MYANMAR_REGIONS,
              "Select region / state…",
              { value: parts.region, known: regionKnown },
            )}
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
          <TextInput
            value={parts.detail}
            onChange={(v) => update({ detail: v })}
            placeholder="Street, building, ward…"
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
    </div>
  );
}

function SaleExtraFields({
  form,
  setForm,
  sold,
}: {
  form: StockItemInput;
  setForm: (next: StockItemInput) => void;
  sold: boolean;
}) {
  const setText = (key: keyof StockItemInput, value: string) => {
    setForm({ ...form, [key]: value === "" ? null : value });
  };
  const setNum = (key: keyof StockItemInput, value: string) => {
    setForm({ ...form, [key]: value === "" ? null : Number(value) });
  };

  return (
    <div className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Field label="Transcaction Type" muted={!sold}>
          <TextInput
            value={asText(form.transaction_type)}
            readOnly={!sold}
            onChange={(v) => setText("transaction_type", v)}
          />
        </Field>
        <Field label="Prefix" muted={!sold}>
          <TextInput
            value={asText(form.sale_prefix)}
            readOnly={!sold}
            onChange={(v) => setText("sale_prefix", v)}
          />
        </Field>
        <Field label="Sale Name" muted={!sold}>
          <TextInput
            value={asText(form.sale_name)}
            readOnly={!sold}
            onChange={(v) => setText("sale_name", v)}
          />
        </Field>
        <Field label="On/Off" muted={!sold}>
          {sold ? (
            <SegmentedPills
              name="on_off"
              options={ON_OFF_OPTIONS}
              value={form.on_off}
              onChange={(v) => setForm({ ...form, on_off: v })}
            />
          ) : (
            <TextInput value={asText(form.on_off) || "-"} readOnly />
          )}
        </Field>
      </div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Field label="Change (%)" muted={!sold}>
          <NumberInput
            value={asText(form.change_percent)}
            readOnly={!sold}
            onChange={(v) => setNum("change_percent", v)}
          />
        </Field>
        <Field label="Return (%)" muted={!sold}>
          <NumberInput
            value={asText(form.return_percent)}
            readOnly={!sold}
            onChange={(v) => setNum("return_percent", v)}
          />
        </Field>
        <Field label="Ready To Sale Amount" muted={!sold}>
          <NumberInput
            value={asText(form.ready_to_sale_amount)}
            readOnly={!sold}
            onChange={(v) => setNum("ready_to_sale_amount", v)}
          />
        </Field>
        <Field label="Amount Different" muted={!sold}>
          <NumberInput
            value={asText(form.amount_different)}
            readOnly={!sold}
            onChange={(v) => setNum("amount_different", v)}
          />
        </Field>
      </div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <Field label="Disscount" muted={!sold}>
          <NumberInput
            value={asText(form.discount)}
            readOnly={!sold}
            onChange={(v) => setNum("discount", v)}
          />
        </Field>
        <Field label="မှတ်ချက်" muted={!sold}>
          <TextInput
            value={asText(form.sale_note)}
            readOnly={!sold}
            onChange={(v) => setText("sale_note", v)}
          />
        </Field>
        <Field label="Old/New" muted={!sold}>
          {sold ? (
            <SegmentedPills
              name="old_new"
              options={OLD_NEW_OPTIONS}
              value={form.old_new}
              onChange={(v) => setForm({ ...form, old_new: v })}
            />
          ) : (
            <TextInput value={asText(form.old_new) || "-"} readOnly />
          )}
        </Field>
      </div>
    </div>
  );
}

function ItemCategorySelect({
  value,
  onChange,
}: {
  value: string | null | undefined;
  onChange: (next: string | null) => void;
}) {
  const current = value?.trim() ?? "";
  const known = ITEM_CATEGORY_OPTIONS.some((o) => o.value === current);
  const options = [
    { value: "", label: "Select item category…", searchKeywords: "clear none blank" },
    ...ITEM_CATEGORY_OPTIONS.map((o) => ({
      value: o.value,
      label: o.label,
      searchKeywords: `${o.value} ${o.searchKeywords}`,
    })),
  ];
  if (current && !known) {
    options.splice(1, 0, {
      value: current,
      label: `${current} (current)`,
      searchKeywords: current,
    });
  }

  return (
    <SearchableSelect
      value={current}
      placeholder="Select item category…"
      searchPlaceholder="Search category (မြန်မာ / English)…"
      options={options}
      onChange={(v) => onChange(v === "" ? null : v)}
    />
  );
}

function BranchFields({
  form,
  setForm,
  branches,
}: {
  form: StockItemInput;
  setForm: (next: StockItemInput) => void;
  branches: readonly { label: string; prefix: string }[];
}) {
  return (
    <>
      <Field label="Branch">
        <NativeSelect
          className="h-9 bg-card"
          value={form.branch ?? ""}
          onChange={(e) => {
            const value = e.target.value;
            if (!value) {
              setForm({ ...form, branch: null, branch_prefix: null });
              return;
            }
            const match = branches.find((b) => b.label === value);
            setForm({
              ...form,
              branch: value,
              branch_prefix: match?.prefix ?? form.branch_prefix,
            });
          }}
        >
          <option value="">Select branch…</option>
          {branches.map((b) => (
            <option key={b.label} value={b.label}>
              {b.label}
            </option>
          ))}
          {form.branch && !branches.some((b) => b.label === form.branch) && (
            <option value={form.branch}>{form.branch}</option>
          )}
        </NativeSelect>
      </Field>
      <Field label="Branch Prefix">
        <TextInput value={asText(form.branch_prefix)} readOnly />
      </Field>
    </>
  );
}

function DiamondForm({
  form,
  setForm,
  isEditing,
}: {
  form: StockItemInput;
  setForm: (next: StockItemInput) => void;
  isEditing: boolean;
}) {
  const isGem = (form.diamond_gem ?? "").toLowerCase() === "gem";

  const setText = (key: keyof StockItemInput, value: string) => {
    setForm({ ...form, [key]: value === "" ? null : value });
  };

  const setNum = (key: keyof StockItemInput, value: string) => {
    const next: StockItemInput = {
      ...form,
      [key]: value === "" ? null : Number(value),
    };
    const ledgerKeys: (keyof StockItemInput)[] = [
      "opening",
      "purchase",
      "inventory_out",
      "original_price",
      "ready_to_sale_price",
    ];
    setForm(ledgerKeys.includes(key) ? withDiamondLedger(next) : next);
  };

  return (
    <div className="space-y-4">
      <SectionCard title="Item Identity & Classification">
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Item Code *">
            <TextInput
              value={asText(form.item_code)}
              readOnly={isEditing}
              onChange={(v) => setText("item_code", v)}
            />
          </Field>
          <Field label="Register Date">
            <DateInput
              value={asText(form.register_date)}
              onChange={(v) => setText("register_date", v)}
            />
          </Field>
          <Field label="Goldsmith Date">
            <DateInput
              value={asText(form.goldsmith_date)}
              onChange={(v) => setText("goldsmith_date", v)}
            />
          </Field>
        </div>

        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Item Category">
            <ItemCategorySelect
              value={form.item_category}
              onChange={(next) => setForm({ ...form, item_category: next })}
            />
          </Field>
          <Field label="Item Type">
            <TextInput
              value={asText(form.item_type)}
              onChange={(v) => setText("item_type", v)}
            />
          </Field>
          <Field label="Item Name">
            <TextInput
              value={asText(form.item_name)}
              onChange={(v) => setText("item_name", v)}
            />
          </Field>
        </div>

        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Stock Type">
            <SegmentedPills
              name="new_return"
              options={DIAMOND_NEW_RETURN}
              value={form.new_return}
              onChange={(v) => setForm({ ...form, new_return: v })}
            />
          </Field>
          <Field label="Stone Type">
            <SegmentedPills
              name="diamond_gem"
              options={STONE_TYPES}
              value={form.diamond_gem}
              onChange={(v) => setForm({ ...form, diamond_gem: v })}
            />
          </Field>
          <Field label="Gender / Fit (ကျားဝတ်/မဝတ်)">
            <SegmentedPills
              name="gender_wear"
              options={GENDER_WEAR_OPTIONS}
              value={form.gender_wear ?? "-"}
              onChange={(v) => setForm({ ...form, gender_wear: v })}
            />
          </Field>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Smith Name">
            <TextInput
              value={asText(form.smith_name)}
              onChange={(v) => setText("smith_name", v)}
            />
          </Field>
          <Field label="String / Ring Spec">
            <TextInput
              value={asText(form.every_long_string_ring)}
              onChange={(v) => setText("every_long_string_ring", v)}
            />
          </Field>
        </div>
      </SectionCard>

      <SectionCard title="Stone & Weight Specifications">
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Dia Qty">
            <NumberInput value={asText(form.dia_qty)} onChange={(v) => setNum("dia_qty", v)} />
          </Field>
          <Field label="Diamond Carat">
            <NumberInput
              value={asText(form.diamond_carat)}
              onChange={(v) => setNum("diamond_carat", v)}
              suffix="ct"
            />
          </Field>
          <Field label="Gram">
            <NumberInput
              value={asText(form.gram)}
              onChange={(v) => setNum("gram", v)}
              suffix="g"
            />
          </Field>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Gems Qty" muted={!isGem}>
            <NumberInput
              value={asText(form.gems_qty)}
              onChange={(v) => setNum("gems_qty", v)}
              readOnly={!isGem}
            />
          </Field>
          <Field label="Gems Carat" muted={!isGem}>
            <NumberInput
              value={asText(form.gems_carat)}
              onChange={(v) => setNum("gems_carat", v)}
              readOnly={!isGem}
              suffix="ct"
            />
          </Field>
        </div>
      </SectionCard>

      <SectionCard title="Pricing & Stock Ledger">
        <p className="text-[11px] text-muted-foreground">Valuation (MMK)</p>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Field label="Original Price">
            <NumberInput
              value={asText(form.original_price)}
              onChange={(v) => setNum("original_price", v)}
            />
          </Field>
          <Field label="GIA Price">
            <NumberInput value={asText(form.gia_price)} onChange={(v) => setNum("gia_price", v)} />
          </Field>
          <Field label="Ready to Sale Price">
            <NumberInput
              value={asText(form.ready_to_sale_price)}
              onChange={(v) => setNum("ready_to_sale_price", v)}
            />
          </Field>
          <Field label="Setting / Mounting Fee (ဒိုင်ခွက်ဖိုး)">
            <NumberInput
              value={asText(form.dial_box_fee)}
              onChange={(v) => setNum("dial_box_fee", v)}
            />
          </Field>
        </div>

        <p className="pt-1 text-[11px] text-muted-foreground">Stock Movement</p>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <Field label="Opening">
            <NumberInput value={asText(form.opening)} onChange={(v) => setNum("opening", v)} />
          </Field>
          <Field label="Purchase">
            <NumberInput value={asText(form.purchase)} onChange={(v) => setNum("purchase", v)} />
          </Field>
          <Field label="Inventory Out">
            <NumberInput
              value={asText(form.inventory_out)}
              onChange={(v) => {
                const next: StockItemInput = {
                  ...form,
                  inventory_out: v === "" ? null : Number(v),
                };
                const withLedger = withDiamondLedger(next);
                setForm(
                  n(withLedger.inventory_out) === 1
                    ? withLedger
                    : clearCustomerDetails(withLedger),
                );
              }}
            />
          </Field>
          <Field label="Closing Qty">
            <NumberInput value={asText(form.closing_qty)} readOnly />
          </Field>
          <Field label="Closing Amount">
            <NumberInput value={asText(form.closing_amount)} readOnly />
          </Field>
        </div>
        {isInventorySold(form) && (
          <p className="text-[11px] text-muted-foreground">
            Inventory Out = 1 → Closing Qty / Amount are zero balance.
          </p>
        )}
      </SectionCard>

      <SectionCard title="Branch, Voucher & Party Details">
        <div className="grid gap-3 sm:grid-cols-3">
          <BranchFields form={form} setForm={setForm} branches={DIAMOND_BRANCHES} />
          <Field label="Sale Date" muted={!isInventorySold(form)}>
            <DateInput
              value={asText(form.sale_date)}
              readOnly={!isInventorySold(form)}
              onChange={(v) => setText("sale_date", v)}
            />
          </Field>
        </div>
        {!isInventorySold(form) && (
          <p className="text-[11px] text-muted-foreground">
            Customer details unlock only when Inventory Out = 1. Otherwise shown as -.
          </p>
        )}
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Voucher No." muted={!isInventorySold(form)}>
            <TextInput
              value={asText(form.voucher_no)}
              readOnly={!isInventorySold(form)}
              onChange={(v) => setText("voucher_no", v)}
            />
          </Field>
          <Field label="Customer Name" muted={!isInventorySold(form)}>
            <TextInput
              value={asText(form.customer_name)}
              readOnly={!isInventorySold(form)}
              onChange={(v) => setText("customer_name", v)}
            />
          </Field>
          <Field label="NRC No." muted={!isInventorySold(form)}>
            <TextInput
              value={asText(form.nrc_no)}
              readOnly={!isInventorySold(form)}
              onChange={(v) => setText("nrc_no", v)}
            />
          </Field>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Phone Number" muted={!isInventorySold(form)}>
            <TextInput
              value={asText(form.phone_number)}
              readOnly={!isInventorySold(form)}
              onChange={(v) => setText("phone_number", v)}
            />
          </Field>
        </div>
        {isInventorySold(form) ? (
          <AddressFields
            address={form.address}
            onChange={(next) => setForm({ ...form, address: next })}
          />
        ) : (
          <Field label="Address" muted>
            <TextInput value={asText(form.address) || "-"} readOnly />
          </Field>
        )}
        <SaleExtraFields form={form} setForm={setForm} sold={isInventorySold(form)} />
      </SectionCard>

      <SectionCard title="Notes">
        <Field label="Remark">
          <Textarea
            rows={2}
            className="min-h-[2.75rem] resize-y"
            value={asText(form.remark)}
            onChange={(e) => setText("remark", e.target.value)}
          />
        </Field>
      </SectionCard>
    </div>
  );
}

function GenericSectionedForm({
  form,
  setForm,
  isEditing,
  stockKey,
}: {
  form: StockItemInput;
  setForm: (next: StockItemInput) => void;
  isEditing: boolean;
  stockKey: string;
}) {
  const isPlatinum = stockKey === "platinum";
  const isGold = stockKey === "gold";
  const isGoldShanShan = stockKey === "gold_shan_shan";
  const isGoldFamily = isGold || isGoldShanShan;

  const newReturnOptions = isPlatinum
    ? PLATINUM_NEW_RETURN
    : isGoldFamily
      ? GOLD_NEW_RETURN
      : DIAMOND_NEW_RETURN;
  const branches = isPlatinum
    ? PLATINUM_BRANCHES
    : isGoldFamily
      ? GOLD_BRANCHES
      : DIAMOND_BRANCHES;
  const codeLabel = isGoldFamily ? "Original Code *" : "Item Code *";
  const categoryLabel = isPlatinum ? "Items Category" : "Item Category";
  const genderLabel = isGoldFamily || isPlatinum ? "ကျားဝတ်/မဝတ်ခွဲရန်" : "ကျားဝတ်/မဝတ်";

  const setText = (key: keyof StockItemInput, value: string) => {
    setForm({ ...form, [key]: value === "" ? null : value });
  };
  const setNum = (key: keyof StockItemInput, value: string) => {
    setForm({ ...form, [key]: value === "" ? null : Number(value) });
  };

  return (
    <div className="space-y-4">
      <SectionCard title="Item Identity & Classification">
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label={codeLabel}>
            <TextInput
              value={asText(form.item_code)}
              readOnly={isEditing}
              onChange={(v) => setText("item_code", v)}
            />
          </Field>
          <Field label="Register Date">
            <DateInput
              value={asText(form.register_date)}
              onChange={(v) => setText("register_date", v)}
            />
          </Field>
          <Field label="Goldsmith Date">
            <DateInput
              value={asText(form.goldsmith_date)}
              onChange={(v) => setText("goldsmith_date", v)}
            />
          </Field>
        </div>

        <div className="grid gap-3 sm:grid-cols-3">
          <Field label={categoryLabel}>
            <ItemCategorySelect
              value={form.item_category}
              onChange={(next) => setForm({ ...form, item_category: next })}
            />
          </Field>
          {(isPlatinum || !isGoldFamily) && (
            <Field label="Item Type">
              <TextInput
                value={asText(form.item_type)}
                onChange={(v) => setText("item_type", v)}
              />
            </Field>
          )}
          <Field label="Item Name">
            <TextInput
              value={asText(form.item_name)}
              onChange={(v) => setText("item_name", v)}
            />
          </Field>
          {isGoldFamily && (
            <Field label="Smith Name">
              <TextInput
                value={asText(form.smith_name)}
                onChange={(v) => setText("smith_name", v)}
              />
            </Field>
          )}
        </div>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <Field label={isPlatinum ? "N/R" : "New/Return"}>
            <SegmentedPills
              name="new_return"
              options={newReturnOptions}
              value={form.new_return}
              onChange={(v) => setForm({ ...form, new_return: v })}
            />
          </Field>
          <Field label={genderLabel}>
            <SegmentedPills
              name="gender_wear"
              options={GENDER_WEAR_OPTIONS}
              value={form.gender_wear ?? "-"}
              onChange={(v) => setForm({ ...form, gender_wear: v })}
            />
          </Field>
          {isPlatinum && (
            <Field label="Colour">
              <TextInput value={asText(form.colour)} onChange={(v) => setText("colour", v)} />
            </Field>
          )}
          {(isGoldFamily || isPlatinum) && (
            <Field label="GS Date">
              <DateInput value={asText(form.gs_date)} onChange={(v) => setText("gs_date", v)} />
            </Field>
          )}
        </div>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {isGoldFamily && (
            <>
              <Field label="Original Density">
                <TextInput
                  value={asText(form.original_density)}
                  onChange={(v) => setText("original_density", v)}
                />
              </Field>
              <Field label="Density">
                <TextInput value={asText(form.density)} onChange={(v) => setText("density", v)} />
              </Field>
            </>
          )}
          {isPlatinum && (
            <Field label="Density">
              <TextInput value={asText(form.density)} onChange={(v) => setText("density", v)} />
            </Field>
          )}
          <Field label="String / Ring Spec">
            <TextInput
              value={asText(form.every_long_string_ring)}
              onChange={(v) => setText("every_long_string_ring", v)}
            />
          </Field>
          {isPlatinum && (
            <Field label="Rang">
              <TextInput value={asText(form.rang)} onChange={(v) => setText("rang", v)} />
            </Field>
          )}
          {isGoldShanShan && (
            <Field label="Range">
              <TextInput value={asText(form.rang)} onChange={(v) => setText("rang", v)} />
            </Field>
          )}
        </div>
      </SectionCard>

      {isPlatinum && (
        <SectionCard title="Weight & Repair">
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="Original Gram">
              <NumberInput value={asText(form.gram)} onChange={(v) => setNum("gram", v)} suffix="g" />
            </Field>
            <Field label="Repair">
              <NumberInput value={asText(form.repair)} onChange={(v) => setNum("repair", v)} />
            </Field>
            <Field label="Repair Finish Gram">
              <NumberInput
                value={asText(form.repair_finish_gram)}
                onChange={(v) => setNum("repair_finish_gram", v)}
                suffix="g"
              />
            </Field>
          </div>
        </SectionCard>
      )}

      {isGoldFamily && (
        <>
          <SectionCard title="Gem & Fee">
            <div className="grid gap-3 sm:grid-cols-3">
              <Field label="ကျောက်ပွင့်ရေ">
                <NumberInput
                  value={asText(form.gem_pieces)}
                  onChange={(v) => setNum("gem_pieces", v)}
                />
              </Field>
              <Field label="ကျောတ်တန်ဖိုး">
                <NumberInput
                  value={asText(form.gem_value)}
                  onChange={(v) => setNum("gem_value", v)}
                />
              </Field>
              <Field label="နာရီ ဒိုင်ခွက်ဖိုး">
                <NumberInput
                  value={asText(form.dial_box_fee)}
                  onChange={(v) => setNum("dial_box_fee", v)}
                />
              </Field>
            </div>
          </SectionCard>

          <SectionCard title="Weight Breakdown">
            <div className="grid gap-3 sm:grid-cols-4">
              {(
                [
                  ["w_k", "W-K"],
                  ["w_p", "W-P"],
                  ["w_y", "W-Y"],
                  ["w_gram", "W-Gram"],
                  ["gs_k", "GS-K"],
                  ["gs_p", "GS-P"],
                  ["gs_y", "GS-Y"],
                  ["gs_gram", "GS-Gram"],
                  ["ws_k", "WS-K"],
                  ["ws_p", "WS-P"],
                  ["ws_y", "WS-Y"],
                  ["ws_gram", "WS-Gram"],
                  ["sa_k", "SA-K"],
                  ["sa_p", "SA-P"],
                  ["sa_y", "SA-Y"],
                  ["sa_gram", "SA-Gram"],
                ] as const
              ).map(([key, label]) => (
                <Field key={key} label={label}>
                  <NumberInput value={asText(form[key])} onChange={(v) => setNum(key, v)} />
                </Field>
              ))}
              {isGold &&
                (
                  [
                    ["sa2_k", "SA2-K"],
                    ["sa2_p", "SA2-P"],
                    ["sa2_y", "SA2-Y"],
                    ["sa2_gram", "SA2-Gram"],
                  ] as const
                ).map(([key, label]) => (
                  <Field key={key} label={label}>
                    <NumberInput value={asText(form[key])} onChange={(v) => setNum(key, v)} />
                  </Field>
                ))}
            </div>
          </SectionCard>

          <SectionCard title="Pricing">
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <Field label="ပန်းတိမ်လက်ခ">
                <NumberInput
                  value={asText(form.goldsmith_fee)}
                  onChange={(v) => setNum("goldsmith_fee", v)}
                />
              </Field>
              <Field label="လက္ကားလက်ခ">
                <NumberInput
                  value={asText(form.lakka_fee)}
                  onChange={(v) => setNum("lakka_fee", v)}
                />
              </Field>
              <Field label="အရောင်းလက်ခ">
                <NumberInput
                  value={asText(form.sales_fee)}
                  onChange={(v) => setNum("sales_fee", v)}
                />
              </Field>
              <Field label="Purchase Gold Price">
                <NumberInput
                  value={asText(form.purchase_gold_price)}
                  onChange={(v) => setNum("purchase_gold_price", v)}
                />
              </Field>
              <Field label="Purchase Amount">
                <NumberInput
                  value={asText(form.purchase_amount)}
                  onChange={(v) => setNum("purchase_amount", v)}
                />
              </Field>
            </div>
          </SectionCard>
        </>
      )}

      <SectionCard title="Stock Ledger">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <Field label="Opening">
            <NumberInput value={asText(form.opening)} onChange={(v) => setNum("opening", v)} />
          </Field>
          <Field label="Purchase">
            <NumberInput value={asText(form.purchase)} onChange={(v) => setNum("purchase", v)} />
          </Field>
          <Field label="Inventory Out">
            <NumberInput
              value={asText(form.inventory_out)}
              onChange={(v) => {
                const next: StockItemInput = {
                  ...form,
                  inventory_out: v === "" ? null : Number(v),
                };
                const withClosing = withSoldClosingBalance(next);
                setForm(
                  n(withClosing.inventory_out) === 1
                    ? withClosing
                    : clearCustomerDetails(withClosing),
                );
              }}
            />
          </Field>
          <Field label="Closing Qty" muted={isInventorySold(form)}>
            <NumberInput
              value={asText(form.closing_qty)}
              readOnly={isInventorySold(form)}
              onChange={(v) => setNum("closing_qty", v)}
            />
          </Field>
          {isPlatinum ? (
            <>
              <Field label="Closing Gram" muted={isInventorySold(form)}>
                <NumberInput
                  value={asText(form.closing_gram)}
                  readOnly={isInventorySold(form)}
                  onChange={(v) => setNum("closing_gram", v)}
                />
              </Field>
              <Field label="PT Amount">
                <NumberInput
                  value={asText(form.pt_amount)}
                  onChange={(v) => setNum("pt_amount", v)}
                />
              </Field>
            </>
          ) : (
            <Field label="Closing Gram" muted={isInventorySold(form)}>
              <NumberInput
                value={asText(form.closing_gram)}
                readOnly={isInventorySold(form)}
                onChange={(v) => setNum("closing_gram", v)}
              />
            </Field>
          )}
        </div>
        {isInventorySold(form) && (
          <p className="text-[11px] text-muted-foreground">
            Inventory Out = 1 → Closing Qty / Gram / Amount are zero balance.
          </p>
        )}
      </SectionCard>

      <SectionCard title="Branch, Voucher & Party Details">
        <div className="grid gap-3 sm:grid-cols-3">
          <BranchFields form={form} setForm={setForm} branches={branches} />
          <Field label="Sale Date" muted={!isInventorySold(form)}>
            <DateInput
              value={asText(form.sale_date)}
              readOnly={!isInventorySold(form)}
              onChange={(v) => setText("sale_date", v)}
            />
          </Field>
        </div>
        {!isInventorySold(form) && (
          <p className="text-[11px] text-muted-foreground">
            Customer details unlock only when Inventory Out = 1. Otherwise shown as -.
          </p>
        )}
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Voucher No." muted={!isInventorySold(form)}>
            <TextInput
              value={asText(form.voucher_no)}
              readOnly={!isInventorySold(form)}
              onChange={(v) => setText("voucher_no", v)}
            />
          </Field>
          <Field label="Customer Name" muted={!isInventorySold(form)}>
            <TextInput
              value={asText(form.customer_name)}
              readOnly={!isInventorySold(form)}
              onChange={(v) => setText("customer_name", v)}
            />
          </Field>
          <Field label="NRC No." muted={!isInventorySold(form)}>
            <TextInput
              value={asText(form.nrc_no)}
              readOnly={!isInventorySold(form)}
              onChange={(v) => setText("nrc_no", v)}
            />
          </Field>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Phone Number" muted={!isInventorySold(form)}>
            <TextInput
              value={asText(form.phone_number)}
              readOnly={!isInventorySold(form)}
              onChange={(v) => setText("phone_number", v)}
            />
          </Field>
        </div>
        {isInventorySold(form) ? (
          <AddressFields
            address={form.address}
            onChange={(next) => setForm({ ...form, address: next })}
          />
        ) : (
          <Field label="Address" muted>
            <TextInput value={asText(form.address) || "-"} readOnly />
          </Field>
        )}
        <SaleExtraFields form={form} setForm={setForm} sold={isInventorySold(form)} />
        {isGoldFamily && (
          <Field label="Purchase Supplier/Internal Goldsmith">
            <SegmentedPills
              name="purchase_supplier"
              options={GOLD_SUPPLIER_OPTIONS}
              value={form.purchase_supplier}
              onChange={(v) => setForm({ ...form, purchase_supplier: v })}
            />
          </Field>
        )}
        {isPlatinum && (
          <Field label="Purchase Supplier/Internal Goldsmith">
            <TextInput
              value={asText(form.purchase_supplier)}
              onChange={(v) => setText("purchase_supplier", v)}
            />
          </Field>
        )}
      </SectionCard>

      <SectionCard title="Notes">
        <Field label="Remark">
          <Textarea
            rows={2}
            className="min-h-[2.75rem] resize-y"
            value={asText(form.remark)}
            onChange={(e) => setText("remark", e.target.value)}
          />
        </Field>
      </SectionCard>
    </div>
  );
}

function AcForm({
  form,
  setForm,
  isEditing,
}: {
  form: StockItemInput;
  setForm: (next: StockItemInput) => void;
  isEditing: boolean;
}) {
  const sold = !!form.sale_date;

  const setText = (key: keyof StockItemInput, value: string) => {
    setForm({ ...form, [key]: value === "" ? null : value });
  };
  const setNum = (key: keyof StockItemInput, value: string) => {
    setForm({ ...form, [key]: value === "" ? null : Number(value) });
  };

  return (
    <div className="space-y-4">
      <SectionCard title="Purchase">
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Purchase Date">
            <DateInput
              value={asText(form.register_date)}
              onChange={(v) => setText("register_date", v)}
            />
          </Field>
          <Field label="Purchase VR">
            <TextInput
              value={asText(form.purchase_vr)}
              onChange={(v) => setText("purchase_vr", v)}
            />
          </Field>
          <Field label="Item Code *">
            <TextInput
              value={asText(form.item_code)}
              readOnly={isEditing}
              onChange={(v) => setText("item_code", v)}
            />
          </Field>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Descriptions">
            <TextInput
              value={asText(form.item_name)}
              onChange={(v) => setText("item_name", v)}
            />
          </Field>
          <Field label="Supplier Name">
            <TextInput
              value={asText(form.purchase_supplier)}
              onChange={(v) => setText("purchase_supplier", v)}
            />
          </Field>
        </div>
      </SectionCard>

      <SectionCard title="Opening Weight">
        <div className="grid gap-3 sm:grid-cols-4">
          <Field label="Opening K">
            <NumberInput value={asText(form.w_k)} onChange={(v) => setNum("w_k", v)} />
          </Field>
          <Field label="Opening P">
            <NumberInput value={asText(form.w_p)} onChange={(v) => setNum("w_p", v)} />
          </Field>
          <Field label="Opening Y">
            <NumberInput value={asText(form.w_y)} onChange={(v) => setNum("w_y", v)} />
          </Field>
          <Field label="Opening Gram">
            <NumberInput value={asText(form.w_gram)} onChange={(v) => setNum("w_gram", v)} suffix="g" />
          </Field>
        </div>
      </SectionCard>

      <SectionCard title="Purchase Weight">
        <div className="grid gap-3 sm:grid-cols-4">
          <Field label="Purchase K">
            <NumberInput value={asText(form.gs_k)} onChange={(v) => setNum("gs_k", v)} />
          </Field>
          <Field label="Purchase P">
            <NumberInput value={asText(form.gs_p)} onChange={(v) => setNum("gs_p", v)} />
          </Field>
          <Field label="Purchase Y">
            <NumberInput value={asText(form.gs_y)} onChange={(v) => setNum("gs_y", v)} />
          </Field>
          <Field label="Purchase Gram">
            <NumberInput value={asText(form.gs_gram)} onChange={(v) => setNum("gs_gram", v)} suffix="g" />
          </Field>
        </div>
      </SectionCard>

      <SectionCard title="Sale / Inventory Out">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Inventory Out Date">
            <DateInput
              value={asText(form.sale_date)}
              onChange={(v) => {
                const next: StockItemInput = {
                  ...form,
                  sale_date: v === "" ? null : v,
                };
                if (!next.sale_date) {
                  setForm({
                    ...next,
                    customer_name: "-",
                    phone_number: "-",
                    nrc_no: "-",
                    address: "-",
                    transaction_type: "-",
                    sale_prefix: "-",
                    sale_name: "-",
                    on_off: "-",
                    change_percent: null,
                    return_percent: null,
                    ready_to_sale_amount: null,
                    amount_different: null,
                    discount: null,
                    sale_note: "-",
                    old_new: "-",
                  });
                  return;
                }
                setForm(next);
              }}
            />
          </Field>
          <Field label="Sale Invoice No">
            <TextInput
              value={asText(form.voucher_no)}
              onChange={(v) => setText("voucher_no", v)}
            />
          </Field>
        </div>
        {!sold && (
          <p className="text-[11px] text-muted-foreground">
            Customer details unlock only when Inventory Out Date is set. Otherwise shown as -.
          </p>
        )}
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Customer Name" muted={!sold}>
            <TextInput
              value={asText(form.customer_name)}
              readOnly={!sold}
              onChange={(v) => setText("customer_name", v)}
            />
          </Field>
          <Field label="Contact No" muted={!sold}>
            <TextInput
              value={asText(form.phone_number)}
              readOnly={!sold}
              onChange={(v) => setText("phone_number", v)}
            />
          </Field>
          <Field label="NRC" muted={!sold}>
            <TextInput
              value={asText(form.nrc_no)}
              readOnly={!sold}
              onChange={(v) => setText("nrc_no", v)}
            />
          </Field>
        </div>
        {sold ? (
          <AddressFields
            address={form.address}
            onChange={(next) => setForm({ ...form, address: next })}
          />
        ) : (
          <Field label="Address" muted>
            <TextInput value={asText(form.address) || "-"} readOnly />
          </Field>
        )}
        <SaleExtraFields form={form} setForm={setForm} sold={sold} />
      </SectionCard>
    </div>
  );
}

export function StockItemFormFields({
  stockKey,
  form,
  setForm,
  isEditing = false,
}: {
  stockKey: string;
  form: StockItemInput;
  setForm: (next: StockItemInput) => void;
  isEditing?: boolean;
}) {
  if (stockKey === "diamond") {
    return <DiamondForm form={form} setForm={setForm} isEditing={isEditing} />;
  }
  if (stockKey === "ac") {
    return <AcForm form={form} setForm={setForm} isEditing={isEditing} />;
  }

  return (
    <GenericSectionedForm
      form={form}
      setForm={setForm}
      isEditing={isEditing}
      stockKey={stockKey}
    />
  );
}

export function formatMoneyShort(value: number | null | undefined): string {
  if (value == null || Number.isNaN(Number(value))) return "—";
  return Number(value).toLocaleString("en-US");
}

export function stockItemHeaderPills(form: StockItemInput): string[] {
  const pills: string[] = [];
  if (form.new_return) pills.push(form.new_return);
  if (form.branch) pills.push(form.branch);
  if (form.closing_qty != null || form.closing_amount != null) {
    const qty = form.closing_qty ?? "—";
    const amt =
      form.closing_amount != null
        ? `${formatMoneyShort(form.closing_amount)} MMK`
        : null;
    pills.push(amt ? `Closing: ${qty} (${amt})` : `Closing: ${qty}`);
  }
  return pills;
}

export function emptyStockItemForm(): StockItemInput {
  return {
    register_date: null,
    item_code: "",
    goldsmith_date: null,
    item_category: null,
    item_name: null,
    diamond_gem: null,
    new_return: null,
    smith_name: null,
    original_density: null,
    density: null,
    gem_pieces: null,
    gem_value: null,
    item_type: null,
    colour: null,
    every_long_string_ring: null,
    dia_qty: null,
    gems_qty: null,
    diamond_carat: null,
    gems_carat: null,
    gram: null,
    repair: null,
    repair_finish_gram: null,
    w_k: null,
    w_p: null,
    w_y: null,
    w_gram: null,
    gs_k: null,
    gs_p: null,
    gs_y: null,
    gs_gram: null,
    ws_k: null,
    ws_p: null,
    ws_y: null,
    ws_gram: null,
    sa_k: null,
    sa_p: null,
    sa_y: null,
    sa_gram: null,
    sa2_k: null,
    sa2_p: null,
    sa2_y: null,
    sa2_gram: null,
    goldsmith_fee: null,
    lakka_fee: null,
    sales_fee: null,
    purchase_gold_price: null,
    purchase_amount: null,
    original_price: null,
    gia_price: null,
    ready_to_sale_price: null,
    branch: null,
    branch_prefix: null,
    rang: null,
    opening: null,
    purchase: null,
    inventory_out: null,
    sale_date: null,
    voucher_no: null,
    purchase_vr: null,
    customer_name: null,
    nrc_no: null,
    phone_number: null,
    address: null,
    transaction_type: null,
    sale_prefix: null,
    sale_name: null,
    on_off: null,
    change_percent: null,
    return_percent: null,
    ready_to_sale_amount: null,
    amount_different: null,
    discount: null,
    sale_note: null,
    old_new: null,
    closing_qty: null,
    closing_gram: null,
    pt_amount: null,
    closing_amount: null,
    purchase_supplier: null,
    gs_date: null,
    remark: null,
    dial_box_fee: null,
    gender_wear: "-",
  };
}

export function stockItemToForm(item: StockItem): StockItemInput {
  const base = emptyStockItemForm();
  const next = { ...base } as StockItemInput;
  (Object.keys(base) as (keyof StockItemInput)[]).forEach((key) => {
    const value = item[key as keyof StockItem];
    (next as Record<string, unknown>)[key] = value ?? null;
  });
  next.item_code = item.item_code ?? "";
  next.register_date = item.register_date ? String(item.register_date).slice(0, 10) : null;
  next.goldsmith_date = item.goldsmith_date ? String(item.goldsmith_date).slice(0, 10) : null;
  next.gs_date = item.gs_date ? String(item.gs_date).slice(0, 10) : null;
  next.sale_date = item.sale_date ? String(item.sale_date).slice(0, 10) : null;
  if (!next.gender_wear) next.gender_wear = "-";
  // Jewellery: Inventory Out = 1; AC: Inventory Out Date (sale_date) set
  if (n(next.inventory_out) !== 1 && !next.sale_date) {
    return clearCustomerDetails(next);
  }
  return next;
}

export function serializeStockForm(form: StockItemInput): string {
  return JSON.stringify(form);
}
