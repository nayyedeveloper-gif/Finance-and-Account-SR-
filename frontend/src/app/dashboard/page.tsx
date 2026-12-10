"use client";

import { useAuthStore } from "@/lib/auth-store";
import { useI18n } from "@/lib/i18n/i18n-store";
import Link from "next/link";
import { Card, CardContent } from "@/components/ui/card";
import { TruncatedText } from "@/components/ui/truncated-text";
import {
  Shield,
  ChevronRight, Package, type LucideIcon,
} from "lucide-react";

// Workbench trim: platform modules only. Add your module's card here —
// the same entry merges into main's moduleCards.
const moduleCards: Record<string, { labelKey: string; icon: LucideIcon; href: string; descKey: string; disabled?: boolean }> = {
  auth: { labelKey: "nav.userManagement", icon: Shield, href: "/dashboard/admin", descKey: "dashboard.desc.auth" },
};

export default function DashboardPage() {
  const user = useAuthStore((s) => s.user);
  const { t } = useI18n();
  const userModules = user?.modules ?? [];
  const isSuperAdmin = user?.is_super_admin;

  const visibleModules = isSuperAdmin
    ? Object.keys(moduleCards)
    : userModules.filter((m) => moduleCards[m]);

  return (
    <div className="space-y-6">
      <div className="relative overflow-hidden rounded-xl bg-primary p-6 text-primary-foreground md:p-8">
        <div className="pointer-events-none absolute -top-16 -right-10 size-56 rounded-full bg-white/10" />
        <div className="pointer-events-none absolute -bottom-20 right-32 size-44 rounded-full bg-white/5" />
        <div className="relative max-w-2xl space-y-2">
          <span className="inline-flex items-center rounded-full bg-white/15 px-2.5 py-0.5 text-xs font-semibold">
            {t("dashboard.enterpriseTag")}
          </span>
          <h1 className="text-2xl font-semibold tracking-tight md:text-3xl">
            {t("dashboard.welcome", { name: user?.name ?? "" })}
          </h1>
          <p className="text-sm leading-relaxed text-white/80">
            {isSuperAdmin
              ? t("dashboard.superAdminDesc")
              : t("dashboard.userDesc", { count: visibleModules.length })}
          </p>
        </div>
      </div>

      <div className="space-y-3">
        <div>
          <h2 className="text-base font-semibold text-foreground">{t("dashboard.modulesTitle")}</h2>
          <p className="mt-0.5 text-sm text-muted-foreground">{t("dashboard.modulesSubtitle")}</p>
        </div>

        {visibleModules.length === 0 ? (
          <Card className="border-dashed py-12">
            <CardContent className="text-center space-y-3">
              <div className="mx-auto w-12 h-12 rounded-full bg-muted flex items-center justify-center text-muted-foreground">
                <Package className="h-6 w-6" />
              </div>
              <div className="space-y-1">
                <p className="font-semibold text-foreground">{t("dashboard.noModules")}</p>
                <p className="text-xs text-muted-foreground max-w-xs mx-auto">{t("dashboard.noModulesDesc")}</p>
              </div>
            </CardContent>
          </Card>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
            {visibleModules.map((modKey) => {
              const card = moduleCards[modKey];
              if (!card) return null;
              const Icon = card.icon;
              if (card.disabled) {
                return (
                  <Card key={modKey} className="py-0 opacity-60 shadow-none">
                    <div className="flex items-center gap-3 p-4">
                      <div className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground">
                        <Icon className="h-5 w-5" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <h3 className="text-sm font-semibold text-foreground"><TruncatedText>{t(card.labelKey)}</TruncatedText></h3>
                          <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground">{t("common.soon")}</span>
                        </div>
                        <p className="mt-0.5 text-xs text-muted-foreground"><TruncatedText>{t(card.descKey)}</TruncatedText></p>
                      </div>
                    </div>
                  </Card>
                );
              }
              return (
                <Card key={modKey} className="group py-0 transition-[border-color,box-shadow] duration-150 hover:border-primary/40 hover:shadow-sm">
                  <Link href={card.href} className="flex items-center gap-3 p-4">
                    <div className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-accent text-primary transition-colors group-hover:bg-primary group-hover:text-primary-foreground">
                      <Icon className="h-5 w-5" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <h3 className="text-sm font-semibold text-foreground"><TruncatedText>{t(card.labelKey)}</TruncatedText></h3>
                      <p className="mt-0.5 text-xs text-muted-foreground"><TruncatedText>{t(card.descKey)}</TruncatedText></p>
                    </div>
                    <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-primary" />
                  </Link>
                </Card>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
