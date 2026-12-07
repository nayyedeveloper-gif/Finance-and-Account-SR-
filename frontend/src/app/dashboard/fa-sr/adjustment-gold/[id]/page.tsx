"use client";

import { useParams, useSearchParams } from "next/navigation";
import { GoldAdjustmentSheet } from "@/modules/fa-sr/components/gold-adjustment-sheet";

export default function FaSrGoldAdjustmentDetailPage() {
  const params = useParams<{ id: string }>();
  const searchParams = useSearchParams();
  const mode = searchParams.get("mode") === "edit" ? "edit" : "view";

  return <GoldAdjustmentSheet id={params.id} mode={mode} />;
}
