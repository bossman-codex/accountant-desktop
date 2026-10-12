import { useMemo, useState } from "react";
import {
  PAYMENT_METHODS,
  type ExpenseInput,
  type OpenDocument,
  type PaymentInput,
  type PaymentKind,
  type PaymentMethod,
} from "../../../shared/ledger.types";
import { Button } from "../../components/Button";
import { useBranches } from "../../app/branches";
import { InlineNotice } from "../../components/InlineNotice";
import { ConfirmationDialog } from "../../ui/ConfirmationDialog";
import { DateInput } from "../../ui/DateInput";
import { EntityPicker } from "../../ui/EntityPicker";
import { MoneyInput } from "../../ui/MoneyInput";
import { SelectInput } from "../../ui/SelectInput";
import { TextInput } from "../../ui/TextInput";
import {
  FormActions,
  FormPage,
  FormRow,
  FormSection,
  TotalsPanel,
} from "../../ui/form/FormLayout";
import {
  LineItemForm,
  LineItemTable,
  type LineItemColumn,
} from "../../ui/form/LineItems";
import {
  useDecimalField,
  useSubmitGuard,
  useUnsavedGuard,
} from "../../ui/form/hooks";
import { describeMasterDataError } from "../../master-data/errors";
import { Money } from "../components";
import {
  isZero,
  money,
  paymentMethodOptions,
  shortDate,
  subtract,
  sum,
  today,
  trimMoney,
} from "../format";
import { useDesktop, useOrgKey, useQuery, useReferenceData } from "../hooks";

interface AllocationDraft {
  documentId: string;
  number: string;
  documentDate: string;
  balanceDue: string;
  amount: string;
}

/**
 * A customer receipt or a supplier payment. The money received or paid is
 * entered once, then applied to open documents one at a time; the table shows
 * what has been applied. Payments post to the ledger as soon as they are
 * recorded, so the form confirms before sending.
 */
export function PaymentForm({
  kind,
  from,
  onCancel,
  onSaved,
}: {
  kind: PaymentKind;
  /** Opened from a document: its party is fixed and it is applied first. */
  from?: { partyId: string; documentId: string; back: string };
  onCancel: () => void;
  onSaved: (journalId: string | null) => void;
}) {
  const desktop = useDesktop();
  const orgKey = useOrgKey();
  const { branches, selectedBranchId } = useBranches();
  const receipt = kind === "customer_receipt";
  const docKind = receipt ? "invoice" : "bill";
  const labels = receipt
    ? {
        title: "receipt",
        party: "Customer",
        bank: "Paid into",
        document: "Invoice",
        back: "Receipts & payments",
      }
    : {
        title: "payment",
        party: "Supplier",
        bank: "Paid from",
        document: "Bill",
        back: "Receipts & payments",
      };
  const refs = useReferenceData({
    banks: true,
    customers: receipt,
    suppliers: !receipt,
  });
  const partyOptions = receipt ? refs.customerOptions : refs.supplierOptions;

  const [partyId, setPartyId] = useState<string | null>(from?.partyId ?? null);
  const [paymentDate, setPaymentDate] = useState(today());
  const [bankAccountId, setBankAccountId] = useState<string | null>(null);
  const [reference, setReference] = useState("");
  // How the money changed hands. It is recorded with the payment and never
  // decides an account; the money moves through "Paid into" above.
  const [paymentMethod, setPaymentMethod] =
    useState<PaymentMethod>("bank_transfer");
  const [allocations, setAllocations] = useState<AllocationDraft[]>([]);
  const [errors, setErrors] = useState<{
    partyId?: string;
    bankAccountId?: string;
    paymentDate?: string;
    allocations?: string;
  }>({});
  const [failure, setFailure] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const { pending, run } = useSubmitGuard();

  const open = useQuery<OpenDocument[]>(
    desktop && partyId
      ? () =>
          desktop.ledger.documents.open({
            kind: docKind,
            partyId,
            ...(selectedBranchId ? { branchId: selectedBranchId } : {}),
          })
      : null,
    `${orgKey}:open:${docKind}:${partyId ?? "none"}:${selectedBranchId ?? "all"}`,
  );
  const openDocuments = useMemo(
    () => (open.data ?? []).filter((d) => !isZero(d.balanceDue)),
    [open.data],
  );
  const [offered, setOffered] = useState(false);

  // ---- the allocation being added or edited --------------------------------
  const [editingId, setEditingId] = useState<string | null>(null);
  const [documentId, setDocumentId] = useState<string | null>(null);
  const amount = useDecimalField();
  const [lineError, setLineError] = useState<string | null>(null);

  const total = sum(allocations.map((a) => a.amount));
  // Opened from a document: that document is the one being settled, so it is
  // chosen for the user. The amount stays theirs to change, and the service
  // still checks the party, the document and what is outstanding.
  if (from && !offered && openDocuments.some((d) => d.id === from.documentId)) {
    setOffered(true);
    setDocumentId(from.documentId);
    const document = openDocuments.find((d) => d.id === from.documentId);
    if (document && !amount.text) amount.set(trimMoney(document.balanceDue));
  }
  const dirty =
    allocations.length > 0 || partyId !== null || reference.trim() !== "";
  const guard = useUnsavedGuard(dirty, {
    title: `Discard this ${labels.title}?`,
    description:
      "What has been entered here has not been recorded and will be lost.",
  });

  const documentOptions = useMemo(
    () =>
      openDocuments
        .filter(
          (d) =>
            d.id === editingId ||
            !allocations.some((a) => a.documentId === d.id),
        )
        .map((d) => ({
          id: d.id,
          label: `${d.number} · ${money(d.balanceDue)} due`,
          secondary: shortDate(d.dueDate),
        })),
    [openDocuments, allocations, editingId],
  );

  const resetLine = () => {
    setEditingId(null);
    setDocumentId(null);
    amount.reset();
    setLineError(null);
  };

  const chooseDocument = (id: string | null) => {
    setDocumentId(id);
    setLineError(null);
    const document = openDocuments.find((d) => d.id === id);
    if (document && !amount.text) amount.set(trimMoney(document.balanceDue));
  };

  const submitLine = () => {
    const document = openDocuments.find((d) => d.id === documentId);
    if (!document)
      return setLineError(
        `Choose the ${labels.document.toLowerCase()} this ${labels.title} settles.`,
      );
    if (amount.error || !amount.value || isZero(amount.value))
      return setLineError("Enter the amount applied.");
    const draft: AllocationDraft = {
      documentId: document.id,
      number: document.number,
      documentDate: document.documentDate,
      balanceDue: document.balanceDue,
      amount: amount.value,
    };
    setAllocations((current) =>
      editingId
        ? current.map((a) => (a.documentId === editingId ? draft : a))
        : [...current, draft],
    );
    setErrors((current) => ({ ...current, allocations: undefined }));
    resetLine();
  };

  const columns: LineItemColumn<AllocationDraft>[] = [
    { key: "number", header: labels.document, render: (a) => a.number },
    {
      key: "date",
      header: "Date",
      width: "8rem",
      render: (a) => shortDate(a.documentDate),
    },
    {
      key: "balance",
      header: "Balance due",
      numeric: true,
      width: "9rem",
      render: (a) => money(a.balanceDue),
    },
    {
      key: "amount",
      header: "Applied",
      numeric: true,
      width: "9rem",
      render: (a) => money(a.amount),
    },
    {
      key: "remaining",
      header: "Remaining",
      numeric: true,
      width: "9rem",
      render: (a) => money(subtract(a.balanceDue, a.amount)),
    },
  ];

  const validate = () => {
    const next: typeof errors = {};
    if (!partyId) next.partyId = `Choose the ${labels.party.toLowerCase()}.`;
    if (!bankAccountId)
      next.bankAccountId = `Choose the account the money is ${receipt ? "paid into" : "paid from"}.`;
    if (!paymentDate) next.paymentDate = "Choose the date.";
    if (allocations.length === 0)
      next.allocations = `Apply this ${labels.title} to at least one ${labels.document.toLowerCase()}.`;
    setErrors(next);
    setFailure(null);
    return Object.keys(next).length === 0;
  };

  const record = () => {
    setConfirming(false);
    if (!desktop || !partyId || !bankAccountId) return;
    if (branches.length > 1 && !selectedBranchId) {
      setFailure(
        "Choose a branch from the top bar before recording this payment.",
      );
      return;
    }
    const input: PaymentInput = {
      ...(selectedBranchId ? { branchId: selectedBranchId } : {}),
      kind,
      partyId,
      paymentDate,
      bankAccountId,
      ...(reference.trim() ? { reference: reference.trim() } : {}),
      paymentMethod,
      allocations: allocations.map((a) => ({
        documentId: a.documentId,
        amount: a.amount,
      })),
    };
    run(async () => {
      const result = await desktop.ledger.payments.record(input);
      if (!result.ok) return setFailure(describeMasterDataError(result.error));
      onSaved(result.data.journalId);
    });
  };

  return (
    <FormPage
      title={receipt ? "New customer receipt" : "New supplier payment"}
      subtitle="Recorded and posted to the ledger in one step; a posted entry is corrected by a reversal."
      back={{
        label: from?.back ?? labels.back,
        onSelect: () => guard.request(onCancel),
      }}
      notice={failure ? <InlineNotice tone="danger" title={failure} /> : null}
      actions={
        <FormActions
          aside={
            allocations.length ? (
              <span>Total applied {money(total)}</span>
            ) : null
          }
        >
          <Button
            type="button"
            variant="secondary"
            onClick={() => guard.request(onCancel)}
            disabled={pending}
          >
            Cancel
          </Button>
          <Button
            type="button"
            variant="primary"
            onClick={() => validate() && setConfirming(true)}
            disabled={pending}
          >
            {pending ? "Recording…" : `Record ${labels.title}`}
          </Button>
        </FormActions>
      }
    >
      <FormSection title={`${receipt ? "Receipt" : "Payment"} details`}>
        <FormRow columns={2}>
          <EntityPicker
            label={labels.party}
            value={partyId}
            options={partyOptions}
            onChange={(id) => {
              setPartyId(id);
              setAllocations([]);
              resetLine();
              setErrors((current) => ({ ...current, partyId: undefined }));
            }}
            placeholder="Name or code"
            required
            loading={refs.loading}
            error={errors.partyId ?? null}
            emptyState={`No matching ${labels.party.toLowerCase()}`}
          />
          <EntityPicker
            label={labels.bank}
            value={bankAccountId}
            options={refs.bankOptions}
            onChange={(id) => {
              setBankAccountId(id);
              setErrors((current) => ({
                ...current,
                bankAccountId: undefined,
              }));
            }}
            placeholder="Bank or cash account"
            required
            loading={refs.loading}
            error={errors.bankAccountId ?? null}
            emptyState={
              refs.truncated.banks
                ? "No match among the bank accounts loaded here. There are more than this form holds."
                : "No matching account"
            }
          />
        </FormRow>
        <FormRow columns={3}>
          <DateInput
            label="Date"
            value={paymentDate}
            onChange={(value) => {
              setPaymentDate(value);
              setErrors((current) => ({ ...current, paymentDate: undefined }));
            }}
            required
            error={errors.paymentDate ?? null}
            className="field--narrow"
          />
          <SelectInput
            label="Payment method"
            value={paymentMethod}
            onChange={(value) =>
              setPaymentMethod((value ?? "bank_transfer") as PaymentMethod)
            }
            options={paymentMethodOptions(PAYMENT_METHODS)}
            className="field--narrow"
          />
          <TextInput
            label="Reference"
            value={reference}
            onChange={setReference}
            maxLength={100}
            help="Cheque, transfer or teller reference."
          />
        </FormRow>
      </FormSection>

      <FormSection
        title={`Applied to ${labels.document.toLowerCase()}s`}
        description={
          partyId
            ? `Open ${labels.document.toLowerCase()}s for this ${labels.party.toLowerCase()}. Apply the ${labels.title} to one at a time.`
            : `Choose the ${labels.party.toLowerCase()} first; their open ${labels.document.toLowerCase()}s appear here.`
        }
      >
        <LineItemForm
          title="Apply amount"
          editing={editingId !== null}
          onSubmit={submitLine}
          onCancelEdit={resetLine}
          addLabel="Apply"
          updateLabel="Update"
          disabled={pending || !partyId}
          error={lineError}
        >
          <FormRow columns={3}>
            <EntityPicker
              label={labels.document}
              value={documentId}
              options={documentOptions}
              onChange={chooseDocument}
              placeholder={
                partyId
                  ? "Number"
                  : `Choose a ${labels.party.toLowerCase()} first`
              }
              disabled={!partyId}
              loading={open.status === "loading"}
              emptyState={
                openDocuments.length
                  ? "All open documents are already applied"
                  : `Nothing open for this ${labels.party.toLowerCase()}`
              }
              required
            />
            <MoneyInput
              label="Amount applied"
              value={amount.text}
              onChange={amount.onChange}
              error={amount.error}
              disabled={!partyId}
              scale={4}
              className="field--narrow"
              help="Defaults to the balance due."
            />
          </FormRow>
        </LineItemForm>

        <LineItemTable
          label={`${labels.title} allocations`}
          columns={columns}
          lines={allocations}
          lineKey={(a) => a.documentId}
          editingKey={editingId}
          onEdit={(a) => {
            setEditingId(a.documentId);
            setDocumentId(a.documentId);
            amount.set(a.amount);
            setLineError(null);
          }}
          onRemove={(a) => {
            setAllocations((current) =>
              current.filter((item) => item.documentId !== a.documentId),
            );
            if (editingId === a.documentId) resetLine();
          }}
          disabled={pending}
          empty={`Nothing applied yet. Choose an open ${labels.document.toLowerCase()} above.`}
          footer={
            <tr>
              <td />
              <td colSpan={3}>Total applied</td>
              <td className="num">
                <Money value={total} strong />
              </td>
              <td />
              <td />
            </tr>
          }
        />
        {errors.allocations ? (
          <p className="field__error" role="status">
            {errors.allocations}
          </p>
        ) : null}
        {allocations.length ? (
          <TotalsPanel
            label="Payment totals"
            rows={[
              { label: "Total applied", value: money(total), strong: true },
            ]}
          />
        ) : null}
      </FormSection>
      <ConfirmationDialog
        open={confirming}
        title={`Record and post this ${labels.title}?`}
        description={`${money(total)} will be posted to the ledger now. A posted entry cannot be edited; it is corrected by a reversal.`}
        confirmLabel="Record and post"
        busy={pending}
        onConfirm={record}
        onCancel={() => setConfirming(false)}
      />
      {guard.dialog}
    </FormPage>
  );
}

/**
 * An expense already paid: one account, one bank or cash account, one amount.
 * It posts immediately, so the form confirms before sending.
 */
export function ExpenseForm({
  onCancel,
  onSaved,
}: {
  onCancel: () => void;
  onSaved: (journalId: string | null) => void;
}) {
  const desktop = useDesktop();
  const { branches, selectedBranchId } = useBranches();
  const refs = useReferenceData({
    accounts: true,
    suppliers: true,
    banks: true,
  });
  const [expenseDate, setExpenseDate] = useState(today());
  const [supplierId, setSupplierId] = useState<string | null>(null);
  const [expenseAccountId, setExpenseAccountId] = useState<string | null>(null);
  const [bankAccountId, setBankAccountId] = useState<string | null>(null);
  const [description, setDescription] = useState("");
  const [reference, setReference] = useState("");
  const [paymentMethod, setPaymentMethod] =
    useState<PaymentMethod>("bank_transfer");
  const amount = useDecimalField();
  const [errors, setErrors] = useState<{
    expenseDate?: string;
    expenseAccountId?: string;
    bankAccountId?: string;
    description?: string;
    amount?: string;
  }>({});
  const [failure, setFailure] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const { pending, run } = useSubmitGuard();

  const dirty =
    description.trim() !== "" ||
    amount.text !== "" ||
    expenseAccountId !== null;
  const guard = useUnsavedGuard(dirty, {
    title: "Discard this expense?",
    description:
      "What has been entered here has not been recorded and will be lost.",
  });

  const validate = () => {
    const next: typeof errors = {};
    if (!expenseDate) next.expenseDate = "Choose the date.";
    if (!expenseAccountId)
      next.expenseAccountId = "Choose the expense account.";
    if (!bankAccountId)
      next.bankAccountId = "Choose the account it was paid from.";
    if (description.trim() === "")
      next.description = "Describe what was bought.";
    if (amount.error || !amount.value || isZero(amount.value))
      next.amount = "Enter an amount greater than zero.";
    setErrors(next);
    setFailure(null);
    return Object.keys(next).length === 0;
  };

  const record = () => {
    setConfirming(false);
    if (!desktop || !expenseAccountId || !bankAccountId || !amount.value)
      return;
    if (branches.length > 1 && !selectedBranchId) {
      setFailure(
        "Choose a branch from the top bar before recording this expense.",
      );
      return;
    }
    const input: ExpenseInput = {
      ...(selectedBranchId ? { branchId: selectedBranchId } : {}),
      expenseDate,
      expenseAccountId,
      bankAccountId,
      amount: amount.value,
      description: description.trim(),
      paymentMethod,
      ...(supplierId ? { supplierId } : {}),
      ...(reference.trim() ? { reference: reference.trim() } : {}),
    };
    run(async () => {
      const result = await desktop.ledger.expenses.record(input);
      if (!result.ok) return setFailure(describeMasterDataError(result.error));
      onSaved(result.data.journalId);
    });
  };

  return (
    <FormPage
      title="New expense"
      subtitle="For money already paid. Money still owed to a supplier belongs in Purchases."
      back={{ label: "Expenses", onSelect: () => guard.request(onCancel) }}
      notice={failure ? <InlineNotice tone="danger" title={failure} /> : null}
      actions={
        <FormActions>
          <Button
            type="button"
            variant="secondary"
            onClick={() => guard.request(onCancel)}
            disabled={pending}
          >
            Cancel
          </Button>
          <Button
            type="button"
            variant="primary"
            onClick={() => validate() && setConfirming(true)}
            disabled={pending}
          >
            {pending ? "Recording…" : "Record expense"}
          </Button>
        </FormActions>
      }
    >
      <FormSection title="Expense details">
        <FormRow columns={3}>
          <DateInput
            label="Date"
            value={expenseDate}
            onChange={(value) => {
              setExpenseDate(value);
              setErrors((current) => ({ ...current, expenseDate: undefined }));
            }}
            required
            error={errors.expenseDate ?? null}
            className="field--narrow"
          />
          <MoneyInput
            label="Amount"
            value={amount.text}
            onChange={(next) => {
              amount.onChange(next);
              setErrors((current) => ({ ...current, amount: undefined }));
            }}
            error={errors.amount ?? amount.error}
            required
            className="field--narrow"
          />
          <SelectInput
            label="Payment method"
            value={paymentMethod}
            onChange={(value) =>
              setPaymentMethod((value ?? "bank_transfer") as PaymentMethod)
            }
            options={paymentMethodOptions(PAYMENT_METHODS)}
            className="field--narrow"
          />
        </FormRow>
        <FormRow columns={2}>
          <TextInput
            label="Reference"
            value={reference}
            onChange={setReference}
            maxLength={100}
          />
          <TextInput
            label="Description"
            value={description}
            onChange={(value) => {
              setDescription(value);
              setErrors((current) => ({ ...current, description: undefined }));
            }}
            required
            maxLength={500}
            error={errors.description ?? null}
          />
        </FormRow>
      </FormSection>

      <FormSection title="Where it posts">
        <FormRow columns={2}>
          <EntityPicker
            label="Expense account"
            value={expenseAccountId}
            options={refs.accountOptions}
            onChange={(id) => {
              setExpenseAccountId(id);
              setErrors((current) => ({
                ...current,
                expenseAccountId: undefined,
              }));
            }}
            placeholder="Account name"
            required
            loading={refs.loading}
            error={errors.expenseAccountId ?? null}
            emptyState={
              refs.truncated.accounts
                ? "No match among the accounts loaded here. There are more than this form holds."
                : "No matching account"
            }
          />
          <EntityPicker
            label="Paid from"
            value={bankAccountId}
            options={refs.bankOptions}
            onChange={(id) => {
              setBankAccountId(id);
              setErrors((current) => ({
                ...current,
                bankAccountId: undefined,
              }));
            }}
            placeholder="Bank or cash account"
            required
            loading={refs.loading}
            error={errors.bankAccountId ?? null}
            emptyState={
              refs.truncated.banks
                ? "No match among the bank accounts loaded here. There are more than this form holds."
                : "No matching account"
            }
          />
        </FormRow>
        <FormRow columns={2}>
          <EntityPicker
            label="Payee (supplier)"
            value={supplierId}
            options={refs.supplierOptions}
            onChange={setSupplierId}
            placeholder="Optional"
            loading={refs.loading}
            emptyState={
              refs.truncated.suppliers
                ? "No match among the suppliers loaded here. There are more than this form holds."
                : "No matching supplier"
            }
            help="Only if this expense was paid to a supplier on your list."
          />
        </FormRow>
      </FormSection>
      <ConfirmationDialog
        open={confirming}
        title="Record and post this expense?"
        description={`${money(amount.value ?? "0")} will be posted to the ledger now. A posted entry cannot be edited; it is corrected by a reversal.`}
        confirmLabel="Record and post"
        busy={pending}
        onConfirm={record}
        onCancel={() => setConfirming(false)}
      />
      {guard.dialog}
    </FormPage>
  );
}
