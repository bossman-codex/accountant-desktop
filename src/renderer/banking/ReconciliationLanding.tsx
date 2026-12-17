import { useState } from "react";
import { useIdentity } from "../app/identity";
import { moduleRoute, navigate } from "../app/router";
import { Button } from "../components/Button";
import { EmptyState } from "../components/EmptyState";
import { SelectInput } from "../ui/SelectInput";
import { useToasts } from "../ui/Toasts";
import { WorkList } from "../ui/WorkList";
import { ListError } from "../master-data/components";
import { useDesktop, useQuery, useRememberedState } from "../master-data/hooks";
import { BankReconciliationSection } from "./BankReconciliationSection";
import { StatementImportForm } from "./StatementImportForm";

/**
 * Banking → Reconciliation: choose a bank account, then work with its
 * statements and reconciliations. The same section appears on each bank
 * account's own page; this is a direct way in. The chosen account is
 * remembered per company.
 */
export function ReconciliationLanding() {
  const desktop = useDesktop();
  const toasts = useToasts();
  const { can, snapshot } = useIdentity();
  const orgKey = snapshot?.activeOrganizationId ?? "none";
  const [chosen, setChosen] = useRememberedState<string | null>(
    `${orgKey}:reconciliation-bank-account`,
    null,
  );
  const [importing, setImporting] = useState(false);
  const accounts = useQuery(
    desktop ? () => desktop.bankAccounts.list({ limit: 200, isActive: true }) : null,
    `${orgKey}:bank-accounts:active`,
  );
  const items = accounts.data?.items ?? [];
  // A remembered account that is no longer active falls back to the first one.
  const account = items.find((a) => a.id === chosen) ?? items[0] ?? null;

  if (importing && account && can("bank.reconcile"))
    return (
      <StatementImportForm
        bankAccount={account}
        onCancel={() => setImporting(false)}
        onImported={({ lines, needsReview }) => {
          setImporting(false);
          toasts.confirm(
            "Statement imported",
            needsReview
              ? `${lines} ${lines === 1 ? "line" : "lines"} · ${needsReview} without a bank transaction ID will be matched by hand`
              : `${lines} ${lines === 1 ? "line" : "lines"}`,
          );
        }}
      />
    );

  return (
    <WorkList
      title="Reconciliation"
      toolbar={
        items.length > 1 && account ? (
          <SelectInput
            label="Bank account"
            value={account.id}
            onChange={(v) => v && setChosen(v)}
            options={items.map((a) => ({
              value: a.id,
              label: a.accountNumberMasked
                ? `${a.accountName} · ${a.accountNumberMasked}`
                : a.accountName,
            }))}
          />
        ) : undefined
      }
    >
      {accounts.status === "error" ? (
        <ListError error={accounts.error} onRetry={accounts.reload} noun="bank accounts" />
      ) : accounts.status !== "ready" ? (
        <p className="muted">Loading bank accounts…</p>
      ) : account === null ? (
        <EmptyState
          title="No active bank accounts"
          text="Statements are imported into a bank account. Add one under Bank Accounts first."
          action={
            can("bank_accounts.view") ? (
              <Button variant="secondary" size="sm" onClick={() => navigate(moduleRoute("bank-accounts"))}>
                Go to Bank Accounts
              </Button>
            ) : undefined
          }
        />
      ) : (
        // Keyed by account so switching accounts starts the section afresh.
        <BankReconciliationSection
          key={account.id}
          account={account}
          onImport={() => setImporting(true)}
        />
      )}
    </WorkList>
  );
}
