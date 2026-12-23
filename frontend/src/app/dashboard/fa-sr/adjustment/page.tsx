"use client";

import { Suspense } from "react";
import { AdjustmentHub } from "@/modules/fa-sr/components/jewellery-adjustment-hub";

export default function FaSrAdjustmentIndexPage() {
  return (
    <Suspense fallback={null}>
      <AdjustmentHub />
    </Suspense>
  );
}
