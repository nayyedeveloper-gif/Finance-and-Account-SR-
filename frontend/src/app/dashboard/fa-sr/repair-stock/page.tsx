"use client";

import { Suspense } from "react";
import { RepairWorkbench } from "@/modules/fa-sr/components/repair-workbench";

export default function FaSrRepairStockPage() {
  return (
    <Suspense fallback={null}>
      <RepairWorkbench />
    </Suspense>
  );
}
