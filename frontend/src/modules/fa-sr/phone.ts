import { toEnDigits } from "./nrc-data";

/** Characters allowed while typing a phone number. */
export const PHONE_CHARS = /[^0-9၀-၉+\s\-().]/g;

/** Subtle example shown under the phone input. */
export const PHONE_HELPER = "09xxxxxxxxx သို့မဟုတ် +959xxxxxxxxx";

export type PhoneStatus = "empty" | "valid" | "unusual" | "invalid";

/** Myanmar local numbers: 09… mobiles and 0-prefixed landlines. */
const LOCAL_RE = /^0\d{6,10}$/;
/** International numbers in E.164 form. */
const E164_RE = /^\+[1-9]\d{6,14}$/;
/** Digit strings that may be real but fall outside the standard shapes. */
const DIGITS_RE = /^\+?\d{4,20}$/;

/**
 * Normalize a phone number for storage: Burmese digits → ASCII, drop
 * separators, collapse interior `+`, `00…` international prefix → `+…`,
 * bare Myanmar international `95…` → `+95…`. Null for blank input.
 */
export function normalizePhone(raw: string | null | undefined): string | null {
  let v = toEnDigits((raw ?? "").trim()).replace(/[^\d+]/g, "");
  v = v.startsWith("+")
    ? "+" + v.slice(1).replace(/\+/g, "")
    : v.replace(/\+/g, "");
  if (v.startsWith("00") && v.length > 2) v = "+" + v.slice(2);
  if (/^95\d{8,10}$/.test(v)) v = `+${v}`;
  return v === "" || v === "+" ? null : v;
}

/**
 * Classify a phone input:
 * - `valid`   — Myanmar local (0…) or E.164 (+…)
 * - `unusual` — a digit string outside the standard shapes; savable only
 *               after the user explicitly confirms the override checkbox
 * - `invalid` — not a plausible number at all
 * - `empty`   — nothing entered
 */
export function assessPhone(raw: string | null | undefined): PhoneStatus {
  const v = normalizePhone(raw);
  if (v === null) return "empty";
  if (LOCAL_RE.test(v) || E164_RE.test(v)) return "valid";
  if (DIGITS_RE.test(v)) return "unusual";
  return "invalid";
}
