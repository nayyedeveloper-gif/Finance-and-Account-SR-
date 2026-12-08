"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";
import en from "@/lib/i18n/en.json";
import mm from "@/lib/i18n/mm.json";

export type Locale = "en" | "mm";

const translations: Record<Locale, Record<string, any>> = { en, mm };

function deepGet(obj: Record<string, any>, path: string): string {
  const keys = path.split(".");
  let val: any = obj;
  for (const key of keys) {
    val = val?.[key];
    if (val === undefined) return path;
  }
  return typeof val === "string" ? val : path;
}

interface I18nState {
  locale: Locale;
  setLocale: (locale: Locale) => void;
  toggle: () => void;
  t: (key: string, params?: Record<string, string | number>) => string;
}

export const useI18n = create<I18nState>()(
  persist(
    (set, get) => ({
      locale: "en",
      setLocale: (locale) => set({ locale }),
      toggle: () => set({ locale: get().locale === "en" ? "mm" : "en" }),
      t: (key, params) => {
        const { locale } = get();
        let str = deepGet(translations[locale], key);
        if (str === key && locale !== "en") {
          str = deepGet(translations.en, key);
        }
        if (params) {
          for (const [k, v] of Object.entries(params)) {
            str = str.replace(new RegExp(`\\{${k}\\}`, "g"), String(v));
          }
        }
        return str;
      },
    }),
    {
      name: "erp-locale",
      partialize: (state) => ({ locale: state.locale }),
    }
  )
);

/** Translate a hardcoded English UI label via the `faSr.h` map (falls back to the label itself). */
export const trField = (label: string): string => {
  const key = `faSr.h.${label}`;
  const value = useI18n.getState().t(key);
  return value === key ? label : value;
};
