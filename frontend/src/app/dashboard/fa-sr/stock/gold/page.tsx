import { redirect } from "next/navigation";

export default function FaSrGoldStockPage() {
  redirect("/dashboard/fa-sr/stock?metal=gold");
}
