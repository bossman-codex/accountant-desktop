import { useMemo, useState } from "react";
import type { JournalVoucherInput } from "../../../shared/ledger.types";
import { Button } from "../../components/Button";
import { useBranches } from "../../app/branches";
import { InlineNotice } from "../../components/InlineNotice";
import { DateInput } from "../../ui/DateInput";
import { EntityPicker, type EntityOption } from "../../ui/EntityPicker";
import { MoneyInput } from "../../ui/MoneyInput";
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
import { localKey } from "../../ui/focus";
import { Money } from "../components";
import { amount as amountText, isZero, subtract, sum, today } from "../format";
import { useDesktop, useReferenceData } from "../hooks";

interface JournalLineDraft {
  key: string;
  accountId: string;
  accountLabel: string;
  description: string;
  debit: string;
  credit: string;
}

/**
 * Manual journal entry as a structured form: the voucher's own details, then
 * one debit or credit line at a time into a review table. Debits and credits
 * are added up as lines are entered; the accounting service remains the
 * authority on whether the entry is acceptable.
 */
export function JournalForm({
  onCancel,
  onSaved,
}: {
  onCancel: () => void;
  onSaved: (journalId: string | null) => void;
}) {
  const desktop = useDesktop();
  const { branches, selectedBranchId } = useBranches();
  const refs = useReferenceData({ accounts: true });
  const [transactionDate, setTransactionDate] = useState(today());
  const [postingDate, setPostingDate] = useState(today());
  const [description, setDescription] = useState("");
  const [reference, setReference] = useState("");
  const [lines, setLines] = useState<JournalLineDraft[]>([]);
  const [errors, setErrors] = useState<{
    description?: string;
    transactionDate?: string;
    postingDate?: string;
    lines?: string;
  }>({});
  const [failure, setFailure] = useState<string | null>(null);
  const { pending, run } = useSubmitGuard();

  // ---- the line being added or edited --------------------------------------
  const [editingKey, setEditingKey] = useState<string | null>(null);
  const [accountId, setAccountId] = useState<string | null>(null);
  const [lineDescription, setLineDescription] = useState("");
  const debit = useDecimalField();
  const credit = useDecimalField();
  const [lineError, setLineError] = useState<string | null>(null);

  const dirty =
    lines.length > 0 ||
    description.trim() !== "" ||
    reference.trim() !== "" ||
    accountId !== null;
  const guard = useUnsavedGuard(dirty, {
    title: "Discard this journal?",
    description: "The lines entered here have not been saved and will be lost.",
  });

  const totalDebit = sum(lines.map((line) => line.debit));
  const totalCredit = sum(lines.map((line) => line.credit));
  const difference = subtract(totalDebit, totalCredit);
  const balanced = isZero(difference);

  const resetLine = () => {
    setEditingKey(null);
    setAccountId(null);
    setLineDescription("");
    debit.reset();
    credit.reset();
    setLineError(null);
  };

  const submitLine = () => {
    const option = refs.accountOptions.find((a) => a.id === accountId);
    if (!option) return setLineError("Choose the account this line posts to.");
    if (debit.error || credit.error)
      return setLineError("Check the amounts on this line.");
    const debitValue = debit.value ?? "0";
    const creditValue = credit.value ?? "0";
    if (isZero(debitValue) && isZero(creditValue))
      return setLineError("Enter a debit or a credit amount.");
    if (!isZero(debitValue) && !isZero(creditValue))
      return setLineError("A line is either a debit or a credit, not both.");
    const line: JournalLineDraft = {
      key: editingKey ?? localKey("line"),
      accountId: option.id,
      accountLabel: option.label,
      description: lineDescription.trim(),
      debit: debitValue,
      credit: creditValue,
    };
    setLines((current) =>
      editingKey
        ? current.map((l) => (l.key === editingKey ? line : l))
        : [...current, line],
    );
    setErrors((current) => ({ ...current, lines: undefined }));
    resetLine();
  };

  const editLine = (line: JournalLineDraft) => {
    setEditingKey(line.key);
    setAccountId(line.accountId);
    setLineDescription(line.description);
    debit.set(isZero(line.debit) ? "" : line.debit);
    credit.set(isZero(line.credit) ? "" : line.credit);
    setLineError(null);
  };

  const removeLine = (line: JournalLineDraft) => {
    setLines((current) => current.filter((l) => l.key !== line.key));
    if (editingKey === line.key) resetLine();
  };

  const columns: LineItemColumn<JournalLineDraft>[] = [
    { key: "account", header: "Account", render: (line) => line.accountLabel },
    {
      key: "description",
      header: "Description",
      render: (line) => line.description,
    },
    {
      key: "debit",
      header: "Debit",
      numeric: true,
      width: "9rem",
      render: (line) => amountText(line.debit),
    },
    {
      key: "credit",
      header: "Credit",
      numeric: true,
      width: "9rem",
      render: (line) => amountText(line.credit),
    },
  ];

  const save = () => {
    const next: typeof errors = {};
    if (description.trim() === "")
      next.description = "Enter what this journal is for.";
    if (!transactionDate) next.transactionDate = "Choose the transaction date.";
    if (!postingDate) next.postingDate = "Choose the posting date.";
    if (lines.length < 2)
      next.lines = "A journal needs at least one debit and one credit line.";
    else if (!balanced)
      next.lines = `Debits and credits must be equal. The entry is out by ${amountText(difference.replace(/^-/, ""))}.`;
    setErrors(next);
    setFailure(null);
    if (branches.length > 1 && !selectedBranchId) {
      setFailure(
        "Choose a branch from the top bar before saving this journal.",
      );
      return;
    }
    if (Object.keys(next).length || !desktop) return;
    const voucher: JournalVoucherInput = {
      ...(selectedBranchId ? { branchId: selectedBranchId } : {}),
      transactionDate,
      postingDate,
      description: description.trim(),
      ...(reference.trim() ? { reference: reference.trim() } : {}),
      lines: lines.map((line) => ({
        accountId: line.accountId,
        debit: line.debit,
        credit: line.credit,
        ...(line.description ? { description: line.description } : {}),
      })),
    };
    run(async () => {
      const result = await desktop.ledger.journals.createBatch([voucher]);
      if (!result.ok) return setFailure(describeMasterDataError(result.error));
      const row = result.data.results[0];
      if (!row || !row.ok)
        return setFailure(row?.error?.message ?? "The journal was not saved.");
      onSaved(row.data?.id ?? null);
    });
  };

  const accountOptions: readonly EntityOption[] = refs.accountOptions;

  return (
    <FormPage
      title="New journal"
      subtitle="A manual journal is saved as a draft; posting it is a separate step from the journal itself."
      back={{ label: "Journal", onSelect: () => guard.request(onCancel) }}
      notice={failure ? <InlineNotice tone="danger" title={failure} /> : null}
      actions={
        <FormActions
          aside={
            lines.length ? (
              <span>
                {lines.length} {lines.length === 1 ? "line" : "lines"} · Debits{" "}
                {amountText(totalDebit)} · Credits {amountText(totalCredit)}
                {balanced ? "" : " · not balanced"}
              </span>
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
            onClick={save}
            disabled={pending}
          >
            {pending ? "Saving…" : "Save draft"}
          </Button>
        </FormActions>
      }
    >
      <FormSection title="Journal details">
        <FormRow columns={3}>
          <DateInput
            label="Transaction date"
            value={transactionDate}
            onChange={(value) => {
              setTransactionDate(value);
              setErrors((current) => ({
                ...current,
                transactionDate: undefined,
              }));
            }}
            required
            error={errors.transactionDate ?? null}
            className="field--narrow"
          />
          <DateInput
            label="Posting date"
            value={postingDate}
            onChange={(value) => {
              setPostingDate(value);
              setErrors((current) => ({ ...current, postingDate: undefined }));
            }}
            required
            error={errors.postingDate ?? null}
            className="field--narrow"
            help="The date this entry hits the ledger."
          />
          <TextInput
            label="Voucher / reference"
            value={reference}
            onChange={setReference}
            maxLength={100}
          />
        </FormRow>
        <FormRow columns={1}>
          <TextInput
            label="Narration"
            value={description}
            onChange={(value) => {
              setDescription(value);
              setErrors((current) => ({ ...current, description: undefined }));
            }}
            required
            maxLength={500}
            error={errors.description ?? null}
            help="What this entry records, in plain words."
          />
        </FormRow>
      </FormSection>

      <FormSection
        title="Lines"
        description="Each line is a debit or a credit to one account. Add the lines one at a time; the table below shows the entry so far."
      >
        <LineItemForm
          title="Add line"
          editing={editingKey !== null}
          onSubmit={submitLine}
          onCancelEdit={resetLine}
          addLabel="Add line"
          updateLabel="Update line"
          disabled={pending}
          error={lineError}
        >
          <FormRow columns={2}>
            <EntityPicker
              label="Account"
              value={accountId}
              options={accountOptions}
              onChange={(id) => {
                setAccountId(id);
                setLineError(null);
              }}
              placeholder="Account name"
              loading={refs.loading}
              emptyState={
                refs.truncated.accounts
                  ? "No match among the accounts loaded here. There are more than this form holds."
                  : "No matching account"
              }
              required
            />
            <TextInput
              label="Line description"
              value={lineDescription}
              onChange={setLineDescription}
              maxLength={500}
            />
          </FormRow>
          <FormRow columns={4}>
            <MoneyInput
              label="Debit"
              value={debit.text}
              onChange={debit.onChange}
              error={debit.error}
              className="field--narrow"
            />
            <MoneyInput
              label="Credit"
              value={credit.text}
              onChange={credit.onChange}
              error={credit.error}
              className="field--narrow"
            />
          </FormRow>
        </LineItemForm>

        <LineItemTable
          label="Journal lines"
          columns={columns}
          lines={lines}
          lineKey={(line) => line.key}
          editingKey={editingKey}
          onEdit={editLine}
          onRemove={removeLine}
          disabled={pending}
          empty="No lines yet. Add the first debit and credit above."
          footer={
            <tr>
              <td />
              <td colSpan={2}>Totals</td>
              <td className="num">
                <Money value={totalDebit} strong />
              </td>
              <td className="num">
                <Money value={totalCredit} strong />
              </td>
              <td />
            </tr>
          }
        />
        {errors.lines ? (
          <p className="field__error" role="status">
            {errors.lines}
          </p>
        ) : null}
        {lines.length ? (
          <TotalsPanel
            label="Journal totals"
            rows={[
              { label: "Total debits", value: amountText(totalDebit) },
              { label: "Total credits", value: amountText(totalCredit) },
              balanced
                ? { label: "Balanced", value: "Yes", strong: true }
                : {
                    label: "Out by",
                    value: amountText(difference.replace(/^-/, "")),
                    strong: true,
                    tone: "danger" as const,
                  },
            ]}
          />
        ) : null}
      </FormSection>
      {guard.dialog}
    </FormPage>
  );
}
