"use client";

import { useState, useMemo } from "react";
import Link from "next/link";
import Image from "next/image";
import { useRouter, usePathname, useSearchParams } from "next/navigation";
import { useAuthStore } from "@/lib/auth-store";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuItem,
  SidebarMenuButton,
  SidebarMenuSub,
  SidebarMenuSubItem,
  SidebarMenuSubButton,
  SidebarRail,
  SidebarTrigger,
  useSidebar,
} from "@/components/ui/sidebar";
import {
  LogOut,
  Languages,
  ChevronRight,
  Database,
  Loader2,
} from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { navItems, type NavItem } from "@/lib/nav-config";
import { useI18n } from "@/lib/i18n/i18n-store";
import { ThemeToggle } from "@/components/theme-toggle";
import { TruncatedText } from "@/components/ui/truncated-text";
import { useIntegrationSidebarSections } from "@/modules/integration/hooks";
import { getSectionIcon } from "@/lib/sections-config";
import { getAuthToken } from "@/lib/auth-token";
import { FaSrPreviewBanner } from "@/modules/fa-sr/components/fa-sr-preview-banner";

export function DashboardShell({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const { user, logout } = useAuthStore();
  const { t, locale, toggle } = useI18n();
  const { isMobile, state: sidebarState, setOpen: setSidebarOpen, setOpenMobile } = useSidebar();
  const [openMenus, setOpenMenus] = useState<Record<string, boolean>>({});
  const [dbDownloading, setDbDownloading] = useState(false);
  const canLoadPodSidebar =
    (user?.is_super_admin ?? false) || (user?.modules?.includes("pod") ?? false);
  const { data: integrationSections } = useIntegrationSidebarSections(canLoadPodSidebar);

  const mergedNavItems = useMemo(() => {
    return navItems.map((item) => {
      // Inject only sections configured to request from POD
      if (item.href === "/dashboard/pod" && item.children) {
        const podSectionNav: NavItem[] = (integrationSections?.pod ?? [])
          .map((s) => ({
            label: locale === "mm" && s.name_mm ? s.name_mm : s.name,
            href: `/dashboard/pod/sections/${s.code}`,
            icon: getSectionIcon(s.code),
            module: "pod",
          }));
        if (podSectionNav.length === 0) return item;
        return {
          ...item,
          children: [...item.children, ...podSectionNav],
        };
      }

      return item;
    });
  }, [integrationSections, locale]);

  const handleLogout = async () => {
    await logout();
    router.push("/login");
  };

  const handleDownloadDatabase = async () => {
    if (dbDownloading) return;
    setDbDownloading(true);
    try {
      const base = process.env.NEXT_PUBLIC_API_URL || "http://127.0.0.1:8080/api/v1";
      const token = typeof window !== "undefined" ? getAuthToken() : null;
      const res = await fetch(`${base}/admin/database/download`, {
        headers: {
          Accept: "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
      });
      if (!res.ok) {
        const data = await res.json().catch(() => null);
        throw new Error(data?.message || "Download failed");
      }

      // Guard against HTML error pages being returned with a 200 status
      // (e.g. Laravel welcome page when routing/auth fails silently).
      const contentType = res.headers.get("content-type") || "";
      if (contentType.includes("text/html")) {
        throw new Error("Server returned an HTML page instead of a database backup. Check your authentication.");
      }

      const cd = res.headers.get("content-disposition") || "";
      const match = cd.match(/filename="?([^";]+)"?/i);
      const downloadedName = match?.[1] || "erp_backup.sql";

      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = downloadedName;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);

      toast.success(t("common.databaseDownloaded"));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : t("common.databaseDownloadFailed"));
    } finally {
      setDbDownloading(false);
    }
  };

  const toggleMenu = (href: string) => {
    setOpenMenus((prev) => ({ ...prev, [href]: !prev[href] }));
  };

  // In the collapsed icon rail submenus are hidden, so a group click
  // expands the sidebar with that group open instead of toggling it.
  const handleGroupClick = (href: string) => {
    if (!isMobile && sidebarState === "collapsed") {
      setSidebarOpen(true);
      setOpenMenus((prev) => ({ ...prev, [href]: true }));
      return;
    }
    toggleMenu(href);
  };

  const closeMobileSidebar = () => {
    if (isMobile) setOpenMobile(false);
  };

  // Strip ?query so pathname comparisons work; for leaf links with a query
  // (e.g. ?view=daily) we additionally require the query params to match.
  const isPathMatch = (href: string): boolean => {
    const path = href.split("?")[0];
    if (pathname === path) return true;
    // Adjustment list lives at /adjustment, while new/view/edit stay on the
    // metal-specific form routes.
    if (path === "/dashboard/fa-sr/adjustment") {
      return (
        pathname.startsWith("/dashboard/fa-sr/adjustment-diamond") ||
        pathname.startsWith("/dashboard/fa-sr/adjustment-platinum") ||
        pathname.startsWith("/dashboard/fa-sr/adjustment-gold")
      );
    }
    // Prefix match only for links deeper than a module root (/dashboard/x)
    // so "module overview" links aren't active on every sub-page.
    return path.split("/").filter(Boolean).length > 2 && pathname.startsWith(path + "/");
  };

  const isLeafActive = (item: NavItem): boolean => {
    if (!isPathMatch(item.href)) return false;
    const query = item.href.split("?")[1];
    if (!query) return true;
    const qp = new URLSearchParams(query);
    for (const [k, v] of qp) {
      if (searchParams.get(k) !== v) return false;
    }
    return true;
  };

  const isItemActive = (item: NavItem): boolean => {
    if (item.children) {
      return item.children.some((child) => isItemActive(child) || isPathMatch(child.href));
    }
    return isLeafActive(item);
  };

  const isChildActive = (child: NavItem): boolean => {
    if (child.children) {
      return child.children.some((c) => isChildActive(c));
    }
    return isLeafActive(child);
  };

  const isItemVisible = (item: NavItem): boolean => {
    if (item.superAdminOnly) return user?.is_super_admin ?? false;
    if (user?.is_super_admin) return true;
    if (!item.module) return true;
    if (!user?.modules?.includes(item.module)) return false;
    if (item.section) {
      const required = Array.isArray(item.section) ? item.section : [item.section];
      if (!required.some((s) => user?.sections?.includes(s))) return false;
    }
    return true;
  };

  const renderItem = (item: NavItem, depth = 0) => {
    const Icon = item.icon;
    const isActive = isItemActive(item);
    const label = item.i18nKey ? t(item.i18nKey) : item.label;
    const soonTag = (
      <span className="ml-auto shrink-0 text-xs text-sidebar-foreground/50">{t("common.soon")}</span>
    );

    if (item.children && item.children.length > 0) {
      const visibleChildren = item.children.filter(isItemVisible);
      if (visibleChildren.length === 0) return null;

      const isOpen = openMenus[item.href] ?? isActive;
      const chevron = (
        <ChevronRight
          className={cn(
            "ml-auto transition-transform duration-200 group-data-[collapsible=icon]:hidden",
            isOpen && "rotate-90"
          )}
        />
      );

      if (depth === 0) {
        return (
          <SidebarMenuItem key={item.href}>
            <SidebarMenuButton
              tooltip={label}
              aria-expanded={isOpen}
              onClick={() => handleGroupClick(item.href)}
              className={cn(
                isActive &&
                  "font-semibold text-sidebar-foreground group-data-[collapsible=icon]:bg-sidebar-primary/10 [&_svg]:text-sidebar-primary"
              )}
            >
              <Icon />
              <TruncatedText side="right">{label}</TruncatedText>
              {chevron}
            </SidebarMenuButton>
            {isOpen && (
              <SidebarMenuSub>
                {visibleChildren.map((child) => renderItem(child, depth + 1))}
              </SidebarMenuSub>
            )}
          </SidebarMenuItem>
        );
      }

      return (
        <SidebarMenuSubItem key={item.href}>
          <SidebarMenuSubButton
            render={<button type="button" />}
            aria-expanded={isOpen}
            className={cn("w-full", isActive && "font-semibold [&>svg]:text-sidebar-primary")}
            onClick={() => toggleMenu(item.href)}
          >
            <Icon />
            <TruncatedText side="right">{label}</TruncatedText>
            {chevron}
          </SidebarMenuSubButton>
          {isOpen && (
            <SidebarMenuSub className="mx-2 px-2">
              {visibleChildren.map((child) => renderItem(child, depth + 1))}
            </SidebarMenuSub>
          )}
        </SidebarMenuSubItem>
      );
    }

    if (depth > 0) {
      return (
        <SidebarMenuSubItem key={item.href}>
          <SidebarMenuSubButton
            render={item.disabled ? <span /> : <Link href={item.href} />}
            isActive={isChildActive(item)}
            aria-disabled={item.disabled || undefined}
            onClick={item.disabled ? undefined : closeMobileSidebar}
          >
            <Icon />
            <TruncatedText side="right">{label}</TruncatedText>
            {item.disabled && soonTag}
          </SidebarMenuSubButton>
        </SidebarMenuSubItem>
      );
    }

    return (
      <SidebarMenuItem key={item.href}>
        <SidebarMenuButton
          render={item.disabled ? undefined : <Link href={item.href} />}
          isActive={isActive}
          disabled={item.disabled}
          tooltip={label}
          onClick={item.disabled ? undefined : closeMobileSidebar}
        >
          <Icon />
          <TruncatedText side="right">{label}</TruncatedText>
          {item.disabled && soonTag}
        </SidebarMenuButton>
      </SidebarMenuItem>
    );
  };

  return (
    <div className="flex h-screen w-full bg-background overflow-hidden">
      <Sidebar collapsible="icon" className="border-sidebar-border">
        <SidebarHeader className="h-14 justify-center border-b border-sidebar-border px-3 py-0 group-data-[collapsible=icon]:px-2">
          <div className="flex items-center gap-3">
            <div className="flex size-10 shrink-0 items-center justify-center rounded-lg border border-sidebar-border bg-white p-0.5 group-data-[collapsible=icon]:size-8">
              <Image src="/logo.png" alt="29 Jewellery" width={292} height={387} priority className="h-full w-auto object-contain" />
            </div>
            <div className="min-w-0 group-data-[collapsible=icon]:hidden">
              <TruncatedText side="right" className="font-heading text-sm font-semibold leading-tight text-sidebar-accent-foreground">{t("common.appName")}</TruncatedText>
              <TruncatedText side="right" className="mt-0.5 text-xs leading-tight text-sidebar-foreground/60">{t("common.appSubtitle")}</TruncatedText>
            </div>
          </div>
        </SidebarHeader>
        <SidebarContent>
          <SidebarGroup>
            <SidebarMenu className="gap-0.5">
              {mergedNavItems
                .filter(isItemVisible)
                .map((item) => renderItem(item))}
            </SidebarMenu>
          </SidebarGroup>
        </SidebarContent>
        <SidebarFooter className="border-t border-sidebar-border">
          <div className="flex items-center gap-3 px-1 py-1 group-data-[collapsible=icon]:hidden">
            <div className="flex size-8 shrink-0 items-center justify-center rounded-full bg-sidebar-primary/10 text-sm font-semibold text-sidebar-primary">
              {user?.name?.charAt(0) || "U"}
            </div>
            <div className="min-w-0 flex-1">
              <TruncatedText side="right" className="text-sm font-medium leading-tight text-sidebar-foreground">{user?.name}</TruncatedText>
              <TruncatedText side="right" className="mt-0.5 text-xs text-sidebar-foreground/60">{user?.email}</TruncatedText>
            </div>
          </div>
          <SidebarMenu>
            <SidebarMenuItem>
              <SidebarMenuButton
                tooltip={t("common.logout")}
                onClick={handleLogout}
                className="text-destructive hover:bg-destructive/10 hover:text-destructive [&_svg]:text-destructive"
              >
                <LogOut />
                <span>{t("common.logout")}</span>
              </SidebarMenuButton>
            </SidebarMenuItem>
          </SidebarMenu>
        </SidebarFooter>
        <SidebarRail />
      </Sidebar>

      <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
        <header className="sticky top-0 z-50 flex h-14 w-full min-w-0 shrink-0 items-center gap-2 border-b bg-card/90 px-4 backdrop-blur-md md:px-6">
          <SidebarTrigger className="-ml-1" />
          <div className="ml-auto flex items-center justify-end gap-2">
            {user?.is_super_admin && (
              <Button
                variant="outline"
                size="sm"
                onClick={handleDownloadDatabase}
                disabled={dbDownloading}
                className="gap-1.5"
                title={t("common.downloadDatabase")}
              >
                {dbDownloading ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Database className="h-4 w-4" />
                )}
                <span className="hidden sm:inline">{t("common.downloadDatabase")}</span>
              </Button>
            )}
            <ThemeToggle />
            <Button
              variant="outline"
              size="sm"
              onClick={toggle}
              className="gap-1.5"
            >
              <Languages className="h-4 w-4" />
              {locale === "en" ? "EN" : "MM"}
            </Button>
            <Badge variant="outline" className="hidden h-6 border-primary/25 bg-primary/5 px-2.5 text-primary sm:inline-flex">
              {user?.is_super_admin ? t("common.superAdmin") : t("common.user")}
            </Badge>
          </div>
        </header>
        <main className="flex-1 min-w-0 min-h-0 overflow-y-auto overflow-x-hidden bg-background">
          <FaSrPreviewBanner />
          <div className="mx-auto w-full max-w-screen-2xl p-4 md:p-6 lg:p-8">{children}</div>
        </main>
      </div>
    </div>
  );
}
