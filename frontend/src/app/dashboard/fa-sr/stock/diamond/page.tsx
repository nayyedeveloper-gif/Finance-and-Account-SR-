import { redirect } from "next/navigation";

export default function FaSrDiamondInventoryPage() {
  redirect("/dashboard/fa-sr/stock?metal=diamond");
}
