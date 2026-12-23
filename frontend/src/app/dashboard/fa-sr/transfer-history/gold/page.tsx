import { redirect } from "next/navigation";

export default function FaSrGoldStockTransferHistoryPage() {
  redirect("/dashboard/fa-sr/transfer-history?metal=gold");
}
