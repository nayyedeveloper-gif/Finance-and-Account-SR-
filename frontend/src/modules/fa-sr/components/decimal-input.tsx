import { useState } from "react";
import { Input } from "@/components/ui/input";

const NUM_RE = /^-?\d*\.?\d*$/;

/**
 * Numeric input that keeps the user's raw text while focused so transient
 * typing ("0.", "1.25…", "-") is never mangled by round-tripping through the
 * parsed value. Commits the parsed number on every keystroke so dependent
 * calculations stay live; reverts to the derived value on blur.
 */
export function DecimalInput({
  value,
  onValue,
  className,
  integer = false,
  placeholder,
  disabled,
}: {
  value: number | null | undefined;
  onValue: (v: number | null) => void;
  className?: string;
  integer?: boolean;
  placeholder?: string;
  disabled?: boolean;
}) {
  const [text, setText] = useState<string | null>(null);
  return (
    <Input
      className={className}
      inputMode="decimal"
      placeholder={placeholder}
      disabled={disabled}
      value={text ?? (value == null ? "" : String(value))}
      onFocus={() => setText(value == null ? "" : String(value))}
      onChange={(e) => {
        const raw = e.target.value.replace(/,/g, "");
        if (!NUM_RE.test(raw)) return;
        setText(raw);
        if (raw === "") {
          onValue(null);
          return;
        }
        const n = Number(raw);
        if (Number.isFinite(n)) onValue(integer ? Math.trunc(n) : n);
      }}
      onBlur={() => setText(null)}
    />
  );
}
