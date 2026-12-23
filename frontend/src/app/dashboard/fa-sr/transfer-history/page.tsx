"use client";

import { Suspense } from "react";
import { TransferHistoryHub } from "@/modules/fa-sr/components/jewellery-stock-hub";

export default function FaSrTransferHistoryPage() {
  return (
    <Suspense fallback={null}>
      <TransferHistoryHub />
    </Suspense>
  );
}
