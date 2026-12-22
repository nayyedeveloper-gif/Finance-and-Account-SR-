import {
  ArrowDownToLine,
  ArrowRightLeft,
  ArrowUpFromLine,
  Banknote,
  BarChart3,
  BookOpen,
  Building2,
  Calculator,
  Database,
  Factory,
  Gauge,
  Hammer,
  Landmark,
  LayoutDashboard,
  Package,
  Palette,
  ReceiptText,
  Shield,
  Tags,
  Users,
  type LucideIcon,
} from "lucide-react";
import type { ComponentType, SVGProps } from "react";
import { FinanceAccountingIcon } from "@/components/icons/finance-accounting-icon";

// Workbench nav — trimmed copy of main project's nav-config.ts.
// Add your module's entry here to see it in the sidebar;
// on merge, the same entry goes into the main project's nav-config.ts.
//
// `module` must match the backend module key — sidebar items are
// auto-filtered by user.modules (module enabled + assigned permissions).

export type NavIcon = LucideIcon | ComponentType<SVGProps<SVGSVGElement>>;

export interface NavItem {
  label: string;
  href: string;
  icon: NavIcon;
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
  {
    label: "F&A (SR)",
    href: "/dashboard/fa-sr",
    icon: FinanceAccountingIcon,
    module: "fa_sr",
    i18nKey: "nav.faSr",
    children: [
      {
        label: "Overview",
        href: "/dashboard/fa-sr/overview",
        icon: LayoutDashboard,
        module: "fa_sr",
        i18nKey: "faSr.overview",
      },
      {
        label: "Master Data",
        href: "/dashboard/fa-sr/master",
        icon: Database,
        module: "fa_sr",
        i18nKey: "nav.masterData",
        children: [
          {
            label: "Branch",
            href: "/dashboard/fa-sr/master/branch",
            icon: Building2,
            module: "fa_sr",
            i18nKey: "nav.faSrBranch",
          },
          {
            label: "Item Category",
            href: "/dashboard/fa-sr/master/item-category",
            icon: Tags,
            module: "fa_sr",
            i18nKey: "nav.faSrItemCategory",
          },
          {
            label: "Item Type",
            href: "/dashboard/fa-sr/master/item-type",
            icon: Tags,
            module: "fa_sr",
            i18nKey: "nav.faSrItemType",
          },
          {
            label: "Item Group",
            href: "/dashboard/fa-sr/master/item-group",
            icon: Tags,
            module: "fa_sr",
            i18nKey: "nav.faSrItemGroup",
          },
          {
            label: "Density",
            href: "/dashboard/fa-sr/master/density",
            icon: Gauge,
            module: "fa_sr",
            i18nKey: "nav.faSrDensity",
          },
          {
            label: "Smith Name",
            href: "/dashboard/fa-sr/master/smith-name",
            icon: Hammer,
            module: "fa_sr",
            i18nKey: "nav.faSrSmithName",
          },
          {
            label: "Production Type",
            href: "/dashboard/fa-sr/master/production-type",
            icon: Factory,
            module: "fa_sr",
            i18nKey: "nav.faSrProductionType",
          },
          {
            label: "Color Type",
            href: "/dashboard/fa-sr/master/color-type",
            icon: Palette,
            module: "fa_sr",
            i18nKey: "nav.faSrColorType",
          },
          {
            label: "Chart of Accounts",
            href: "/dashboard/fa-sr/master/chart-of-accounts",
            icon: BookOpen,
            module: "fa_sr",
            i18nKey: "nav.faSrChartOfAccounts",
          },
          {
            label: "Bank Accounts",
            href: "/dashboard/fa-sr/master/bank-accounts",
            icon: Landmark,
            module: "fa_sr",
            i18nKey: "nav.faSrBankAccounts",
          },
        ],
      },
      {
        label: "GIA Price Calculator",
        href: "/dashboard/fa-sr/gia-price",
        icon: Calculator,
        module: "fa_sr",
        i18nKey: "nav.faSrGiaPrice",
      },
      {
        label: "Adjustment",
        href: "/dashboard/fa-sr/adjustment",
        icon: Calculator,
        module: "fa_sr",
        i18nKey: "nav.faSrAdjustment",
        children: [
          {
            label: "Adjustment for Diamond",
            href: "/dashboard/fa-sr/adjustment-diamond",
            icon: Calculator,
            module: "fa_sr",
            i18nKey: "nav.faSrDiamondAdjustment",
          },
          {
            label: "Adjustment for Platinum",
            href: "/dashboard/fa-sr/adjustment-platinum",
            icon: Calculator,
            module: "fa_sr",
            i18nKey: "nav.faSrPlatinumAdjustment",
          },
          {
            label: "Adjustment for Gold",
            href: "/dashboard/fa-sr/adjustment-gold",
            icon: Calculator,
            module: "fa_sr",
            i18nKey: "nav.faSrGoldAdjustment",
          },
        ],
      },
      {
        label: "Stock Inventory",
        href: "/dashboard/fa-sr/stock",
        icon: Package,
        module: "fa_sr",
        i18nKey: "faSr.stockInventory",
        children: [
          {
            label: "Diamond Inventory",
            href: "/dashboard/fa-sr/stock/diamond",
            icon: Package,
            module: "fa_sr",
            i18nKey: "nav.faSrDiamondInventory",
          },
          {
            label: "Platinum Inventory",
            href: "/dashboard/fa-sr/stock/platinum",
            icon: Package,
            module: "fa_sr",
            i18nKey: "nav.faSrPlatinumInventory",
          },
          {
            label: "Gold Inventory",
            href: "/dashboard/fa-sr/stock/gold",
            icon: Package,
            module: "fa_sr",
            i18nKey: "nav.faSrGoldInventory",
          },
          {
            label: "AC Gold Inventory",
            href: "/dashboard/fa-sr/stock/gold-ac",
            icon: Package,
            module: "fa_sr",
            i18nKey: "nav.faSrGoldAcInventory",
          },
        ],
      },
      {
        label: "Transfer History",
        href: "/dashboard/fa-sr/transfer-history",
        icon: ArrowRightLeft,
        module: "fa_sr",
        i18nKey: "nav.faSrTransferHistory",
        children: [
          {
            label: "Diamond Stock Transfer History",
            href: "/dashboard/fa-sr/transfer-history/diamond",
            icon: ArrowRightLeft,
            module: "fa_sr",
            i18nKey: "nav.faSrDiamondStockTransferHistory",
          },
          {
            label: "Platinum Stock Transfer History",
            href: "/dashboard/fa-sr/transfer-history/platinum",
            icon: ArrowRightLeft,
            module: "fa_sr",
            i18nKey: "nav.faSrPlatinumStockTransferHistory",
          },
          {
            label: "Gold Stock Transfer History",
            href: "/dashboard/fa-sr/transfer-history/gold",
            icon: ArrowRightLeft,
            module: "fa_sr",
            i18nKey: "nav.faSrGoldStockTransferHistory",
          },
          {
            label: "AC Gold Stock Transfer History",
            href: "/dashboard/fa-sr/transfer-history/gold-ac",
            icon: ArrowRightLeft,
            module: "fa_sr",
            i18nKey: "nav.faSrGoldAcStockTransferHistory",
          },
        ],
      },
      {
        label: "Vouchers & Invoices",
        href: "/dashboard/fa-sr/vouchers",
        icon: ReceiptText,
        module: "fa_sr",
        i18nKey: "nav.vouchersInvoices",
        children: [
          {
            label: "Sales Invoices",
            href: "/dashboard/fa-sr/vouchers/sales-invoices",
            icon: ReceiptText,
            module: "fa_sr",
            section: "sales_invoices",
            i18nKey: "nav.salesInvoices",
          },
          {
            label: "Purchase Vouchers",
            href: "/dashboard/fa-sr/vouchers/purchase-vouchers",
            icon: ReceiptText,
            module: "fa_sr",
            section: "purchase_vouchers",
            i18nKey: "nav.purchaseVouchers",
          },
          {
            label: "Receipt Voucher",
            href: "/dashboard/fa-sr/accounting/receipt-voucher",
            icon: ArrowDownToLine,
            module: "fa_sr",
            section: "receipt_vouchers",
            i18nKey: "nav.receiptVoucher",
          },
          {
            label: "Payment Voucher",
            href: "/dashboard/fa-sr/accounting/payment-voucher",
            icon: ArrowUpFromLine,
            module: "fa_sr",
            section: "payment_vouchers",
            i18nKey: "nav.paymentVoucher",
          },
        ],
      },
      {
        label: "Accounting Management",
        href: "/dashboard/fa-sr/accounting",
        icon: BookOpen,
        module: "fa_sr",
        i18nKey: "nav.accountingManagement",
        children: [
          {
            label: "Cash Book",
            href: "/dashboard/fa-sr/accounting/cash-book",
            icon: BookOpen,
            module: "fa_sr",
            section: "accounting_books",
            i18nKey: "nav.cashBook",
          },
          {
            label: "Director Office Book",
            href: "/dashboard/fa-sr/accounting/director-office-book",
            icon: BookOpen,
            module: "fa_sr",
            section: "accounting_books",
            i18nKey: "nav.directorOfficeBook",
          },
          {
            label: "Sale Advance Voucher",
            href: "/dashboard/fa-sr/accounting/sale-advance",
            icon: ReceiptText,
            module: "fa_sr",
            section: "sale_advance",
            i18nKey: "nav.saleAdvanceVoucher",
          },
          {
            label: "Account Receivable",
            href: "/dashboard/fa-sr/accounting/account-receivable",
            icon: Banknote,
            module: "fa_sr",
            section: "account_receivable",
            i18nKey: "nav.accountReceivable",
          },
          {
            label: "Journal",
            href: "/dashboard/fa-sr/accounting/journal",
            icon: BookOpen,
            module: "fa_sr",
            section: "journal",
            i18nKey: "nav.journal",
          },
          {
            label: "Advance Payment",
            href: "/dashboard/fa-sr/accounting/advance-payment",
            icon: Banknote,
            module: "fa_sr",
            section: ["advance_payment", "advance_receipt"],
            i18nKey: "nav.advancePayment",
          },
        ],
      },
      {
        label: "Reports",
        href: "/dashboard/fa-sr/reports",
        icon: BarChart3,
        module: "fa_sr",
        section: "reports",
        i18nKey: "nav.reports",
      },
      {
        label: "AC Gold Report",
        href: "/dashboard/fa-sr/reports/gold-ac",
        icon: BarChart3,
        module: "fa_sr",
        section: "reports",
        i18nKey: "nav.faSrGoldAcReport",
      },
      {
        label: "User Management",
        href: "/dashboard/fa-sr/users",
        icon: Users,
        module: "fa_sr",
        section: "users",
        i18nKey: "nav.faSrUsers",
      },
    ],
  },
  { label: "User Management", href: "/dashboard/admin", icon: Shield, module: "auth", superAdminOnly: true, i18nKey: "nav.userManagement" },
];
