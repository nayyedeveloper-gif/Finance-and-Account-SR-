import { useEffect, useState } from "react";
import { Input } from "@/components/ui/input";

const NUM_RE = /^-?\d*\.?\d*$/;

function shownValue(value: number | null | undefined) {
  return value == null ? "" : String(value);
}

/** True while the raw text is still a typing of `value` ("0.", "4", "-"). */
function textStillRepresents(text: string, value: number | null | undefined) {
  if (text === "") return value == null;
  if (text === "-" || text === "." || text === "-.") return value == null;
  if (text.endsWith(".")) {
    const head = text.slice(0, -1);
    if (head === "" || head === "-") return value == null;
    const n = Number(head);
    return Number.isFinite(n) && n === value;
  }
  const n = Number(text);
  return Number.isFinite(n) && n === value;
}

/**
 * Numeric input that keeps the user's raw text while focused so transient
 * typing ("0.", "1.25…", "-") is never mangled by round-tripping through the
 * parsed value. Commits the parsed number on every keystroke so dependent
 * calculations stay live; reverts to the derived value on blur, and also when
 * the stored value changes from outside the field.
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
  const [focused, setFocused] = useState(false);
  useEffect(() => {
    setText((current) => {
      if (current == null) return current;
      return textStillRepresents(current, value) ? current : null;
    });
  }, [value]);
  return (
    <Input
      className={className}
      inputMode="decimal"
      placeholder={placeholder}
      disabled={disabled}
      value={focused && text != null ? text : shownValue(value)}
      onFocus={() => {
        setFocused(true);
        setText(shownValue(value));
      }}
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
      onBlur={() => {
        setFocused(false);
        setText(null);
      }}
    />
  );
}
