import { redirect } from "next/navigation";

export default function FaSrGoldAcReportPage() {
  redirect("/dashboard/fa-sr/reports?metal=AC%20Gold");
}
