import { useEffect, useState } from "react";

// Hash routing inside the single bundled document, so navigation never leaves
// the trusted renderer URL. Only destinations that exist resolve; unknown
// hashes are treated as the dashboard rather than inventing placeholder routes.
export const HOME_ROUTE = "#/";
export const LAB_ROUTE = "#/lab";

export type RouteId =
  | "home"
  | "shortcuts"
  | "lab"
  // Books (entry registers). A record id opens the journal or document.
  | "journal"
  | "sales"
  | "purchases"
  | "banking"
  | "receipts"
  | "payments"
  | "expenses"
  | "payroll"
  // Ledgers. "ledger/<accountId>" opens that account's general ledger.
  | "accounts"
  | "ledger"
  | "customers"
  | "suppliers"
  | "products-services"
  | "bank-accounts"
  // Banking → Reconciliation; with a record id, one reconciliation.
  | "reconciliations"
  // Reports
  | "trial-balance"
  | "profit-loss"
  | "balance-sheet"
  | "receivables"
  | "payables"
  | "tax-liabilities"
  // Setup
  | "periods"
  // Settings (workspaces the approved navigation already lists)
  | "company"
  | "users-access"
  | "branches"
  | "audit-log"
  | "approvals";

export interface Route {
  id: RouteId;
  /** Present when a record is open inside the workspace. */
  recordId?: string;
  /** Present for an additive deep link into an existing create workflow. */
  action?: "new";
}

const MODULES: Record<string, RouteId> = Object.fromEntries(
  (
    [
      "shortcuts",
      "journal",
      "sales",
      "purchases",
      "banking",
      "receipts",
      "payments",
      "expenses",
      "payroll",
      "accounts",
      "ledger",
      "customers",
      "suppliers",
      "products-services",
      "bank-accounts",
      "reconciliations",
      "trial-balance",
      "profit-loss",
      "balance-sheet",
      "receivables",
      "payables",
      "tax-liabilities",
      "periods",
      "company",
      "users-access",
      "branches",
      "audit-log",
      "approvals",
    ] as const
  ).map((id) => [id, id]),
);

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const CREATABLE = new Set<RouteId>([
  "sales",
  "purchases",
  "receipts",
  "payments",
  "expenses",
  "customers",
  "suppliers",
  "products-services",
]);

export const moduleRoute = (id: RouteId) => `#/${id}`;
export const recordRoute = (id: RouteId, recordId: string) =>
  `#/${id}/${recordId}`;
export const newRoute = (id: RouteId) => `#/${id}/new`;

export function resolveRoute(hash: string, labEnabled: boolean): Route {
  if (labEnabled && hash === LAB_ROUTE) return { id: "lab" };
  const match = /^#\/([a-z-]+)(?:\/([^/]+))?\/?$/.exec(hash);
  if (match) {
    const module = MODULES[match[1]!];
    if (module) {
      if (match[2] === undefined) return { id: module };
      if (match[2] === "new" && CREATABLE.has(module))
        return { id: module, action: "new" };
      if (UUID.test(match[2]))
        return { id: module, recordId: match[2].toLowerCase() };
    }
  }
  return { id: "home" };
}

export function navigate(hash: string): void {
  window.location.hash = hash;
}

export function useHashRoute(labEnabled: boolean): Route {
  const [hash, setHash] = useState(() => window.location.hash);
  useEffect(() => {
    const update = () => setHash(window.location.hash);
    window.addEventListener("hashchange", update);
    return () => window.removeEventListener("hashchange", update);
  }, []);
  return resolveRoute(hash, labEnabled);
}
