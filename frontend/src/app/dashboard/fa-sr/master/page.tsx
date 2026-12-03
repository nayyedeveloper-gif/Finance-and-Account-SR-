"use client";

import Link from "next/link";
import { BookOpen, Building2, Factory, Gauge, Hammer, Landmark, Palette, Tags, Workflow } from "lucide-react";
import { useI18n } from "@/lib/i18n/i18n-store";

const ITEMS = [
  {
    href: "/dashboard/fa-sr/master/branch",
    titleKey: "nav.faSrBranch",
    descKey: "faSr.branchMasterDesc",
    icon: Building2,
  },
  {
    href: "/dashboard/fa-sr/master/item-category",
    titleKey: "nav.faSrItemCategory",
    descKey: "faSr.itemCategoryMasterDesc",
    icon: Tags,
  },
  {
    href: "/dashboard/fa-sr/master/item-type",
    titleKey: "nav.faSrItemType",
    descKey: "faSr.itemTypeMasterDesc",
    icon: Tags,
  },
  {
    href: "/dashboard/fa-sr/master/item-group",
    titleKey: "nav.faSrItemGroup",
    descKey: "faSr.itemGroupMasterDesc",
    icon: Tags,
  },
  {
    href: "/dashboard/fa-sr/master/density",
    titleKey: "nav.faSrDensity",
    descKey: "faSr.densityMasterDesc",
    icon: Gauge,
  },
  {
    href: "/dashboard/fa-sr/master/transaction-type",
    titleKey: "nav.faSrTransactionType",
    descKey: "faSr.transactionTypeMasterDesc",
    icon: Workflow,
  },
  {
    href: "/dashboard/fa-sr/master/smith-name",
    titleKey: "nav.faSrSmithName",
    descKey: "faSr.smithNameMasterDesc",
    icon: Hammer,
  },
  {
    href: "/dashboard/fa-sr/master/production-type",
    titleKey: "nav.faSrProductionType",
    descKey: "faSr.productionTypeMasterDesc",
    icon: Factory,
  },
  {
    href: "/dashboard/fa-sr/master/color-type",
    titleKey: "nav.faSrColorType",
    descKey: "faSr.colorTypeMasterDesc",
    icon: Palette,
  },
  {
    href: "/dashboard/fa-sr/master/chart-of-accounts",
    titleKey: "nav.faSrChartOfAccounts",
    descKey: "faSr.chartOfAccountsDesc",
    icon: BookOpen,
  },
  {
    href: "/dashboard/fa-sr/master/bank-accounts",
    titleKey: "nav.faSrBankAccounts",
    descKey: "faSr.bankAccountsDesc",
    icon: Landmark,
  },
] as const;

export default function FaSrMasterIndexPage() {
  const { t } = useI18n();

  return (
    <div className="space-y-6">
      <div>
        <p className="text-sm text-muted-foreground">{t("nav.faSr")}</p>
        <h1 className="text-2xl font-semibold tracking-tight text-foreground">
          {t("faSr.masterData")}
        </h1>
        <p className="text-muted-foreground">{t("faSr.masterDataHubDesc")}</p>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        {ITEMS.map((item) => (
          <Link
            key={item.href}
            href={item.href}
            className="flex items-start gap-3 rounded-xl border border-border/80 bg-card/40 p-4 transition-colors hover:bg-muted/40"
          >
            <item.icon className="mt-0.5 h-5 w-5 text-muted-foreground" />
            <div>
              <p className="font-medium text-foreground">{t(item.titleKey)}</p>
              <p className="text-sm text-muted-foreground">{t(item.descKey)}</p>
            </div>
          </Link>
        ))}
      </div>
    </div>
  );
}
