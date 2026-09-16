import type { IconName } from "../components/Icon";
import { HOME_ROUTE, LAB_ROUTE, moduleRoute, type RouteId } from "./router";

export interface NavigationItem {
  id: string;
  label: string;
  icon: IconName;
  href: string;
  route: RouteId;
  /** API permission required to see this destination. */
  permission?: string;
}

export interface NavigationGroup {
  id: string;
  label?: string;
  items: NavigationItem[];
  /** Pinned to the bottom of the sidebar. */
  bottom?: boolean;
  /** Rendered only in development builds. */
  developmentOnly?: boolean;
}

const item = (id: RouteId, label: string, icon: IconName, permission?: string): NavigationItem => ({
  id,
  label,
  icon,
  href: moduleRoute(id),
  route: id,
  ...(permission ? { permission } : {}),
});

/**
 * Ledger-first ERP navigation (see docs/erp-redesign.md): books where work is
 * entered, ledgers where balances live, reports built from the ledger, and setup
 * last. Only destinations that exist are listed; nothing is shown greyed out.
 */
export const navigationGroups: readonly NavigationGroup[] = [
  {
    id: "workspace",
    items: [{ id: "home", label: "Dashboard", icon: "home", href: HOME_ROUTE, route: "home" }],
  },
  {
    id: "books",
    label: "Books",
    items: [
      item("journal", "Journal", "accounting", "journals.view"),
      item("sales", "Sales", "sales", "invoices.view"),
      item("purchases", "Purchases", "purchases", "bills.view"),
      item("banking", "Receipts & payments", "banking", "payments.view"),
      item("expenses", "Expenses", "expenses", "expenses.view"),
    ],
  },
  {
    id: "ledgers",
    label: "Ledgers",
    items: [
      item("accounts", "Chart of accounts", "ledger", "accounts.view"),
      item("ledger", "General ledger", "ledger", "reports.view"),
      item("customers", "Customers", "party", "customers.view"),
      item("suppliers", "Suppliers", "party", "suppliers.view"),
      item("bank-accounts", "Bank & cash", "banking", "bank_accounts.view"),
    ],
  },
  {
    id: "reports",
    label: "Reports",
    items: [
      item("trial-balance", "Trial balance", "reports", "reports.view"),
      item("profit-loss", "Profit & loss", "reports", "reports.view"),
      item("balance-sheet", "Balance sheet", "reports", "reports.view"),
      item("receivables", "Receivables ageing", "reports", "reports.view"),
      item("payables", "Payables ageing", "reports", "reports.view"),
      item("tax-liabilities", "Tax liabilities", "tax", "tax.view"),
    ],
  },
  {
    id: "setup",
    label: "Setup",
    bottom: true,
    items: [item("periods", "Accounting periods", "settings", "periods.view")],
  },
  {
    id: "development",
    label: "Development",
    developmentOnly: true,
    items: [{ id: "lab", label: "UI Lab", icon: "lab", href: LAB_ROUTE, route: "lab" }],
  },
];

/** Groups visible for the given environment. */
export function visibleNavigationGroups(development: boolean): NavigationGroup[] {
  return navigationGroups.filter((group) => development || !group.developmentOnly);
}

/** Applies real permissions: destinations the user cannot view are removed, and empty groups disappear. */
export function permittedNavigationGroups(
  development: boolean,
  can: (permission: string) => boolean,
): NavigationGroup[] {
  return visibleNavigationGroups(development)
    .map((group) => ({ ...group, items: group.items.filter((entry) => !entry.permission || can(entry.permission)) }))
    .filter((group) => group.items.length > 0);
}
