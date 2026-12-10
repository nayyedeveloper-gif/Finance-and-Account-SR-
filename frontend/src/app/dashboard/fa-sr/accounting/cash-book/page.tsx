"use client";

import { LedgerBookView } from "@/modules/fa-sr/components/ledger-book-view";

export default function AccountingCashBookPage() {
  return (
    <LedgerBookView
      bookType="cash_book"
      title="Cash Book"
      description="Receipts and payments recorded in the cash book."
    />
  );
}
