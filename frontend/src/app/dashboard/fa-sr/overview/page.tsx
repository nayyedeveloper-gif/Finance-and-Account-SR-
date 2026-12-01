"use client";

import { Construction } from "lucide-react";
import { useI18n } from "@/lib/i18n/i18n-store";

export default function FaSrOverviewPage() {
  const { t } = useI18n();

  return (
    <div className="space-y-6">
      <div>
        <p className="text-sm text-muted-foreground">{t("nav.faSr")}</p>
        <h1 className="text-2xl font-semibold tracking-tight text-foreground">
          {t("faSr.overview")}
        </h1>
        <p className="text-muted-foreground">{t("faSr.overviewDesc")}</p>
      </div>

      <div className="flex flex-col items-center justify-center gap-3 rounded-xl border border-dashed bg-muted/20 px-6 py-20 text-center">
        <Construction className="h-10 w-10 text-muted-foreground" />
        <p className="text-lg font-medium text-foreground">{t("common.comingSoon")}</p>
        <p className="max-w-md text-sm text-muted-foreground">
          {t("faSr.overviewComingSoonBody")}
        </p>
      </div>
    </div>
  );
}
