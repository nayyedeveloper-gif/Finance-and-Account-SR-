"use client";

import { Suspense } from "react";
import { StockInventoryHub } from "@/modules/fa-sr/components/jewellery-stock-hub";

export default function FaSrStockPage() {
  return (
    <Suspense fallback={null}>
      <StockInventoryHub />
    </Suspense>
  );
}
