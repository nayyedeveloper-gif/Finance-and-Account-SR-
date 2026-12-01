"use client";

import { LookupMaster } from "@/modules/fa-sr/components/lookup-master";
import { useI18n } from "@/lib/i18n/i18n-store";

export default function FaSrTransactionTypeMasterPage() {
  const { t } = useI18n();

  return (
    <LookupMaster
      kind="transaction-types"
      title={t("faSr.transactionTypesTitle")}
      singular={t("nav.faSrTransactionType")}
      caption={t("faSr.transactionTypeMasterDesc")}
    />
  );
}
