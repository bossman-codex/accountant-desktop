import type { IconName } from "../components/Icon";
import { HOME_ROUTE, LAB_ROUTE, moduleRoute, type RouteId } from "./router";

/**
 * THE approved MVP navigation, and the only place it is defined.
 *
 * The product owner owns this structure: labels, order, grouping and which
 * destinations appear are product decisions, not implementation details. Pages
 * never declare navigation of their own, a new route does not earn a place
 * here, and a new backend capability does not either — see CLAUDE.md.
 *
 * Destinations whose screens do not exist yet may be recorded here as
 * `available: false`, but they are not rendered in the product navigation.
 */

export interface NavigationChild {
  id: string;
  /** Exact approved, user-facing label. */
  label: string;
  /** The real destination, when one exists. */
  route?: RouteId;
  /** API permission required to see this destination. */
  permission?: string;
  /** False until the screen exists; unavailable items are not rendered. */
  available: boolean;
}

export interface NavigationEntry {
  id: string;
  label: string;
  icon: IconName;
  /** Top-level destinations (Home, AI Accountant) carry their own route. */
  route?: RouteId;
  href?: string;
  permission?: string;
  available: boolean;
  /** An expandable section; its children are the destinations. */
  children?: NavigationChild[];
  /** Rendered only in development builds. */
  developmentOnly?: boolean;
}

const child = (
  id: string,
  label: string,
  route?: RouteId,
  permission?: string,
): NavigationChild => ({
  id,
  label,
  available: route !== undefined,
  ...(route ? { route } : {}),
  ...(permission ? { permission } : {}),
});

export const navigationEntries: readonly NavigationEntry[] = [
  {
    id: "shortcuts",
    label: "Dashboard",
    icon: "search",
    route: "shortcuts",
    href: "#/shortcuts",
    available: true,
  },
  {
    id: "home",
    label: "Home",
    icon: "home",
    route: "home",
    href: HOME_ROUTE,
    available: true,
  },
  {
    id: "sales",
    label: "Sales",
    icon: "sales",
    available: true,
    children: [
      child("invoices", "Invoices", "sales", "invoices.view"),
      child("customers", "Customers", "customers", "customers.view"),
      child(
        "products-services",
        "Products & Services",
        "products-services",
        "products_services.view",
      ),
      child("sales-payments", "Payments", "receipts", "payments.view"),
    ],
  },
  {
    id: "purchases",
    label: "Purchases",
    icon: "purchases",
    available: true,
    children: [
      child("bills", "Bills", "purchases", "bills.view"),
      child("suppliers", "Suppliers", "suppliers", "suppliers.view"),
      child("expenses", "Expenses", "expenses", "expenses.view"),
      child("purchase-payments", "Payments", "payments", "payments.view"),
    ],
  },
  {
    id: "banking",
    label: "Banking",
    icon: "banking",
    available: true,
    children: [
      child(
        "bank-accounts",
        "Bank Accounts",
        "bank-accounts",
        "bank_accounts.view",
      ),
      // Added at the product owner's request (2026-12-17).
      child("reconciliation", "Reconciliation", "reconciliations", "bank.view"),
    ],
  },
  {
    id: "accounting",
    label: "Accounting",
    icon: "accounting",
    available: true,
    children: [
      child(
        "chart-of-accounts",
        "Chart of Accounts",
        "accounts",
        "accounts.view",
      ),
      child(
        "accounting-periods",
        "Accounting Periods",
        "periods",
        "periods.view",
      ),
    ],
  },
  {
    id: "reports",
    label: "Reports",
    icon: "reports",
    available: true,
    children: [
      child("profit-loss", "Profit & Loss", "profit-loss", "reports.view"),
      child("balance-sheet", "Balance Sheet", "balance-sheet", "reports.view"),
      child("trial-balance", "Trial Balance", "trial-balance", "reports.view"),
      child("general-ledger", "General Ledger", "ledger", "reports.view"),
    ],
  },
  {
    id: "tax",
    label: "Tax",
    icon: "tax",
    available: true,
    children: [
      child("tax-overview", "Tax Overview"),
      child("tax-transactions", "Tax Transactions"),
      child("tax-review", "Tax Review"),
    ],
  },
  { id: "ai-accountant", label: "AI Accountant", icon: "ai", available: false },
  {
    id: "settings",
    label: "Settings",
    icon: "settings",
    available: true,
    children: [
      child("company", "Company", "company", "organization.view"),
      child(
        "users-access",
        "Users & Access",
        "users-access",
        "organization.manage_members",
      ),
      child("branches", "Branches", "branches", "branches.view"),
      child("approvals", "Approvals", "approvals", "approvals.view"),
      child("audit-log", "Audit Log", "audit-log", "audit.view"),
    ],
  },
  {
    id: "development",
    label: "UI Lab",
    icon: "lab",
    route: "lab",
    href: LAB_ROUTE,
    available: true,
    developmentOnly: true,
  },
];

/** The href for a destination that exists; undefined while it does not. */
export const navigationHref = (entry: {
  route?: RouteId;
  href?: string;
  available: boolean;
}): string | undefined =>
  !entry.available
    ? undefined
    : (entry.href ?? (entry.route ? moduleRoute(entry.route) : undefined));

/**
 * The approved structure with this membership's permissions applied: a real
 * destination the user cannot view disappears, and a section left with nothing
 * disappears with it. Destinations without a real route are omitted.
 */
export function visibleNavigation(
  development: boolean,
  can: (permission: string) => boolean,
): NavigationEntry[] {
  return navigationEntries
    .filter((entry) => development || !entry.developmentOnly)
    .filter((entry) => entry.available)
    .map((entry) =>
      entry.children
        ? {
            ...entry,
            children: entry.children.filter(
              (item) =>
                item.available && (!item.permission || can(item.permission)),
            ),
          }
        : entry,
    )
    .filter((entry) =>
      entry.children
        ? entry.children.length > 0
        : !entry.permission || can(entry.permission),
    );
}

/** The section a route belongs to, for auto-expansion and the parent's state. */
export function sectionForRoute(route: RouteId): string | null {
  const entry = navigationEntries.find((candidate) =>
    candidate.children?.some((item) => item.route === route),
  );
  return entry?.id ?? null;
}

/** The child destination a route belongs to, for the active item. */
export function childForRoute(route: RouteId): string | null {
  for (const entry of navigationEntries) {
    const match = entry.children?.find((item) => item.route === route);
    if (match) return match.id;
  }
  return null;
}
