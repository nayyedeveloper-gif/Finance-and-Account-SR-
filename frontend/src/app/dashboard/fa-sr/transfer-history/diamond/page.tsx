import { redirect } from "next/navigation";

export default function FaSrDiamondStockTransferHistoryPage() {
  redirect("/dashboard/fa-sr/transfer-history?metal=diamond");
}
