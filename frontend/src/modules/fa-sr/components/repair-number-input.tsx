"use client";

import { DecimalInput } from "@/modules/fa-sr/components/decimal-input";

/** @deprecated Use {@link DecimalInput} directly; kept for the repair module's existing call sites. */
export function RepairNumberInput({
  value,
  onChange,
  className,
  readOnly,
  exact = false,
}: {
  value: number | null | undefined;
  onChange: (value: number | null) => void;
  className?: string;
  readOnly?: boolean;
  exact?: boolean;
}) {
  return <DecimalInput value={value} onValue={onChange} className={className} readOnly={readOnly} exact={exact} />;
}
