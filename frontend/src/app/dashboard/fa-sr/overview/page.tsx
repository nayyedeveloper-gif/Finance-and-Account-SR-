"use client";

import Link from "next/link";
import {
  ArrowRightLeft,
  BarChart3,
  BookOpen,
  Calculator,
  ChevronRight,
  Database,
  Package,
  ReceiptText,
  Users,
  Wrench,
  type LucideIcon,
} from "lucide-react";
import { Card } from "@/components/ui/card";
import { TruncatedText } from "@/components/ui/truncated-text";
import { useI18n } from "@/lib/i18n/i18n-store";

const CARDS: Array<{
  href: string;
  titleKey: string;
  descKey: string;
  icon: LucideIcon;
}> = [
  {
    href: "/dashboard/fa-sr/master",
    titleKey: "faSr.masterData",
    descKey: "faSr.masterDataDesc",
    icon: Database,
  },
  {
    href: "/dashboard/fa-sr/gia-price",
    titleKey: "nav.faSrGiaPrice",
    descKey: "faSr.giaPriceDesc",
    icon: Calculator,
  },
  {
    href: "/dashboard/fa-sr/adjustment?metal=diamond",
    titleKey: "nav.faSrAdjustment",
    descKey: "faSr.adjustmentDesc",
    icon: Calculator,
  },
  {
    href: "/dashboard/fa-sr/repair-stock?metal=diamond&stage=register",
    titleKey: "nav.faSrRepairStock",
    descKey: "faSr.repairStockDesc",
    icon: Wrench,
  },
  {
    href: "/dashboard/fa-sr/stock?metal=diamond",
    titleKey: "faSr.stockInventory",
    descKey: "faSr.diamondInventoryDesc",
    icon: Package,
  },
  {
    href: "/dashboard/fa-sr/transfer-history?metal=diamond",
    titleKey: "nav.faSrTransferHistory",
    descKey: "faSr.diamondStockTransferHistoryDesc",
    icon: ArrowRightLeft,
  },
  {
    href: "/dashboard/fa-sr/vouchers",
    titleKey: "nav.vouchersInvoices",
    descKey: "faSr.vouchersInvoicesDesc",
    icon: ReceiptText,
  },
  {
    href: "/dashboard/fa-sr/accounting/cash-book",
    titleKey: "nav.accountingManagement",
    descKey: "faSr.accountingManagementDesc",
    icon: BookOpen,
  },
  {
    href: "/dashboard/fa-sr/reports",
    titleKey: "nav.reports",
    descKey: "faSr.reportsDesc",
    icon: BarChart3,
  },
  {
    href: "/dashboard/fa-sr/users",
    titleKey: "nav.faSrUsers",
    descKey: "faSr.usersDesc",
    icon: Users,
  },
];

export default function FaSrOverviewPage() {
  const { t } = useI18n();

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-foreground">
          {t("nav.faSr")}
        </h1>
        <p className="text-muted-foreground">{t("faSr.overviewDesc")}</p>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {CARDS.map((card) => {
          const Icon = card.icon;
          return (
            <Card
              key={card.href}
              className="group py-0 transition-[border-color,box-shadow] duration-150 hover:border-primary/40 hover:shadow-sm"
            >
              <Link href={card.href} className="flex items-center gap-3 p-4">
                <div className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-accent text-primary transition-colors group-hover:bg-primary group-hover:text-primary-foreground">
                  <Icon className="h-5 w-5" />
                </div>
                <div className="min-w-0 flex-1">
                  <h3 className="text-sm font-semibold text-foreground">
                    <TruncatedText>{t(card.titleKey)}</TruncatedText>
                  </h3>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    <TruncatedText multiline>{t(card.descKey)}</TruncatedText>
                  </p>
                </div>
                <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-primary" />
              </Link>
            </Card>
          );
        })}
      </div>
    </div>
  );
}
