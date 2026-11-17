import {
  LayoutDashboard,
  Shield,
  type LucideIcon,
} from "lucide-react";

// Workbench nav — trimmed copy of main project's nav-config.ts.
// Add your module's entry here to see it in the sidebar;
// on merge, the same entry goes into the main project's nav-config.ts.
//
// `module` must match the backend module key — sidebar items are
// auto-filtered by user.modules (module enabled + assigned permissions).

export interface NavItem {
  label: string;
  href: string;
  icon: LucideIcon;
  disabled?: boolean;
  badge?: string;
  superAdminOnly?: boolean;
  module?: string;
  section?: string | string[];
  i18nKey?: string;
  children?: NavItem[];
}

export const navItems: NavItem[] = [
  { label: "Dashboard", href: "/dashboard", icon: LayoutDashboard, module: "dashboard", i18nKey: "nav.dashboard" },
  { label: "User Management", href: "/dashboard/admin", icon: Shield, module: "auth", superAdminOnly: true, i18nKey: "nav.userManagement" },
];
