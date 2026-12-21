"use client";

import { PHONE_HELPER } from "@/modules/fa-sr/phone";

/** Subtle Burmese example shown under phone inputs. */
export function PhoneHelper() {
  return <p className="mt-1 text-[11px] text-muted-foreground">{PHONE_HELPER}</p>;
}

/**
 * Explicit confirmation shown when a phone looks like an unusual-length
 * digit string — must be checked before such numbers can be saved.
 */
export function PhoneOverrideCheck({
  checked,
  onChange,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <label className="mt-1 flex cursor-pointer items-center gap-1.5 text-[11px] text-muted-foreground">
      <input
        type="checkbox"
        className="h-3.5 w-3.5 accent-slate-600"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
      />
      ဖုန်းနံပါတ်ပုံစံ ထူးဆန်းနေပါသည် — သိမ်းရန် အတည်ပြုပါ
    </label>
  );
}
