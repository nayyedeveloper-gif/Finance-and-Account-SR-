"use client";

import { useParams, useSearchParams } from "next/navigation";
import { DiamondAdjustmentSheet } from "@/modules/fa-sr/components/diamond-adjustment-sheet";

export default function FaSrDiamondAdjustmentDetailPage() {
  const params = useParams<{ id: string }>();
  const searchParams = useSearchParams();
  const mode = searchParams.get("mode") === "edit" ? "edit" : "view";

  return <DiamondAdjustmentSheet id={params.id} mode={mode} />;
}
