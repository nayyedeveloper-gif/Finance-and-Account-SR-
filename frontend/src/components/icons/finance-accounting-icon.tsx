import type { SVGProps } from "react";

/** Finance & Accounting mark — ledger + currency, Lucide-compatible sizing. */
export function FinanceAccountingIcon({
  className,
  ...props
}: SVGProps<SVGSVGElement>) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
      {...props}
    >
      <rect x="3" y="4" width="11" height="16" rx="1.5" />
      <path d="M6 8h5" />
      <path d="M6 12h5" />
      <path d="M6 16h3" />
      <circle cx="17.5" cy="14.5" r="3.5" />
      <path d="M17.5 12.75v3.5" />
      <path d="M16 14.5h3" />
    </svg>
  );
}
