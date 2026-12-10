"use client";

import { LedgerBookView } from "@/modules/fa-sr/components/ledger-book-view";

export default function AccountingDirectorOfficeBookPage() {
  return (
    <LedgerBookView
      bookType="director_office_book"
      title="Director Office Book"
      description="Receipts and payments recorded in the director office book."
    />
  );
}
