import { redirect } from "next/navigation";

export default function FaSrPlatinumStockPage() {
  redirect("/dashboard/fa-sr/stock?metal=platinum");
}
