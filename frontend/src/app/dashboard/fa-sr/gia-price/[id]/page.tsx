"use client";

import { useParams, useSearchParams } from "next/navigation";
import { GiaPriceSheet } from "@/modules/fa-sr/components/gia-price-sheet";

export default function FaSrGiaPriceDetailPage() {
  const params = useParams<{ id: string }>();
  const searchParams = useSearchParams();
  const mode = searchParams.get("mode") === "edit" ? "edit" : "view";

  return <GiaPriceSheet id={params.id} mode={mode} />;
}
