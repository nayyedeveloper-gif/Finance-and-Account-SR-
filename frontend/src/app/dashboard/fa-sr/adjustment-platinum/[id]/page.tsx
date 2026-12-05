"use client";

import { useParams, useSearchParams } from "next/navigation";
import { PlatinumAdjustmentSheet } from "@/modules/fa-sr/components/platinum-adjustment-sheet";

export default function FaSrPlatinumAdjustmentDetailPage() {
  const params = useParams<{ id: string }>();
  const searchParams = useSearchParams();
  const mode = searchParams.get("mode") === "edit" ? "edit" : "view";

  return <PlatinumAdjustmentSheet id={params.id} mode={mode} />;
}
