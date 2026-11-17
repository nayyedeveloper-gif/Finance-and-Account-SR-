"use client";

import { useEffect } from "react";
import { useI18n } from "@/lib/i18n/i18n-store";

export function LocaleSync() {
  const { locale } = useI18n();

  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);

  return null;
}
