import { useMemo } from "react";
import type { ReportEnvelope, ReportRequest } from "../../shared/ledger.types";
import type {
  Account,
  BankAccount,
  Customer,
  Supplier,
} from "../../shared/master-data.types";
import { useIdentity } from "../app/identity";
import type { EntityOption } from "../ui/EntityPicker";
import { useDebounced, useDesktop, useQuery } from "../master-data/hooks";

export { useDebounced, useDesktop, useQuery };

/** Organization key for query caching; components remount on a company switch anyway. */
export function useOrgKey(): string {
  return useIdentity().snapshot?.activeOrganizationId ?? "none";
}

/** Runs one report; `request` null skips the call (e.g. no account chosen yet). */
export function useReport<T>(request: ReportRequest | null) {
  const desktop = useDesktop();
  const orgKey = useOrgKey();
  return useQuery<ReportEnvelope<T>>(
    desktop && request ? () => desktop.ledger.report<T>(request) : null,
    `${orgKey}:report:${JSON.stringify(request)}`,
  );
}

export const accountOption = (a: Account): EntityOption => ({
  id: a.id,
  label: a.name,
  secondary: `${a.accountType.charAt(0).toUpperCase()}${a.accountType.slice(1)}`,
});

/**
 * Reference data every register needs for its pickers: the active chart of
 * accounts, customers, suppliers and bank accounts. Loaded once per screen.
 */
export function useReferenceData(needs: {
  accounts?: boolean;
  customers?: boolean;
  suppliers?: boolean;
  banks?: boolean;
}) {
  const desktop = useDesktop();
  const orgKey = useOrgKey();
  const accounts = useQuery<{ items: Account[]; hasMore: boolean }>(
    desktop && needs.accounts
      ? () => desktop.accounts.list({ limit: 500, isActive: true })
      : null,
    `${orgKey}:ref:accounts:${needs.accounts}`,
  );
  const customers = useQuery<{ items: Customer[]; hasMore: boolean }>(
    desktop && needs.customers
      ? () => desktop.customers.list({ limit: 200, isActive: true })
      : null,
    `${orgKey}:ref:customers:${needs.customers}`,
  );
  const suppliers = useQuery<{ items: Supplier[]; hasMore: boolean }>(
    desktop && needs.suppliers
      ? () => desktop.suppliers.list({ limit: 200, isActive: true })
      : null,
    `${orgKey}:ref:suppliers:${needs.suppliers}`,
  );
  const banks = useQuery<{ items: BankAccount[]; hasMore: boolean }>(
    desktop && needs.banks
      ? () => desktop.bankAccounts.list({ limit: 200, isActive: true })
      : null,
    `${orgKey}:ref:banks:${needs.banks}`,
  );
  return useMemo(
    () => ({
      accounts: accounts.data?.items ?? [],
      accountOptions: (accounts.data?.items ?? []).map(accountOption),
      customers: customers.data?.items ?? [],
      suppliers: suppliers.data?.items ?? [],
      customerOptions: (customers.data?.items ?? []).map((c) => ({
        id: c.id,
        label: c.name,
        secondary: c.customerCode,
      })),
      supplierOptions: (suppliers.data?.items ?? []).map((s) => ({
        id: s.id,
        label: s.name,
        secondary: s.supplierCode,
      })),
      banks: banks.data?.items ?? [],
      bankOptions: (banks.data?.items ?? []).map((b) => ({
        id: b.id,
        label: b.accountName,
        secondary: b.bankName ?? undefined,
      })),
      loading: [accounts, customers, suppliers, banks].some(
        (q) => q.status === "loading",
      ),
      // The service returned more records than a picker holds, so "no match"
      // means "not among the ones loaded" and the picker must say so.
      truncated: {
        accounts: accounts.data?.hasMore ?? false,
        customers: customers.data?.hasMore ?? false,
        suppliers: suppliers.data?.hasMore ?? false,
        banks: banks.data?.hasMore ?? false,
      },
      reloadParties: () => {
        customers.reload();
        suppliers.reload();
      },
    }),
    [accounts, customers, suppliers, banks],
  );
}
