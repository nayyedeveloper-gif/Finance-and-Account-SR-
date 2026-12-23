import { redirect } from "next/navigation";

export default function FaSrItemMasterPage() {
  redirect("/dashboard/fa-sr/stock?metal=diamond");
}