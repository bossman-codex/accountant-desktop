import { useState } from "react";
import { Button } from "../components/Button";
import { InlineNotice } from "../components/InlineNotice";
import { DateInput } from "../ui/DateInput";
import { DecimalInput } from "../ui/DecimalInput";
import { EntityPicker } from "../ui/EntityPicker";
import { MoneyInput } from "../ui/MoneyInput";
import { SelectInput } from "../ui/SelectInput";
import { TextArea } from "../ui/TextArea";
import { TextInput } from "../ui/TextInput";
import {
  FormActions,
  FormPage,
  FormRow,
  FormSection,
  TotalsPanel,
} from "../ui/form/FormLayout";
import {
  LineItemForm,
  LineItemTable,
  type LineItemColumn,
} from "../ui/form/LineItems";
import {
  useDecimalField,
  useSubmitGuard,
  useUnsavedGuard,
} from "../ui/form/hooks";
import {
  formatMoney,
  multiplyDecimals,
  roundDecimal,
  sumDecimals,
} from "../ui/decimal";
import { localKey } from "../ui/focus";
import {
  DEMO_CURRENCY,
  accountLabel,
  demoAccounts,
  demoLineOptions,
  demoParties,
  optionLabel,
  statusOptions,
  type DemoLine,
  type DemoRecord,
  type DemoStatus,
} from "./demo-data";

/**
 * The Lab's structured create/edit form: record details, a line-item form and
 * the line-items review table, exactly the pattern real transaction entry
 * uses. Everything is fictional and in memory.
 */
export function DemoForm({
  record,
  onCancel,
  onSave,
}: {
  /** Present when editing; absent when creating. */
  record?: DemoRecord | null;
  onCancel: () => void;
  onSave: (record: DemoRecord) => void;
}) {
  const editing = Boolean(record);
  const [reference, setReference] = useState(record?.reference ?? "");
  const [name, setName] = useState(record?.name ?? "");
  const [date, setDate] = useState(record?.date ?? "");
  const [status, setStatus] = useState<DemoStatus>(record?.status ?? "draft");
  const [partyId, setPartyId] = useState<string | null>(
    record?.partyId ?? null,
  );
  const [notes, setNotes] = useState(record?.notes ?? "");
  const [lines, setLines] = useState<DemoLine[]>(record?.lines ?? []);
  const [errors, setErrors] = useState<{
    reference?: string;
    name?: string;
    date?: string;
    partyId?: string;
    lines?: string;
  }>({});
  const [failure, setFailure] = useState<string | null>(null);
  const { pending, run } = useSubmitGuard();

  // ---- the line being added or edited --------------------------------------
  const [editingKey, setEditingKey] = useState<string | null>(null);
  const [description, setDescription] = useState("");
  const [accountId, setAccountId] = useState<string | null>(null);
  const [option, setOption] = useState("none");
  const quantity = useDecimalField("1");
  const rate = useDecimalField();
  const [lineError, setLineError] = useState<string | null>(null);

  const total = sumDecimals(lines.map((line) => line.amount));
  const dirty =
    reference !== (record?.reference ?? "") ||
    name !== (record?.name ?? "") ||
    date !== (record?.date ?? "") ||
    partyId !== (record?.partyId ?? null) ||
    notes !== (record?.notes ?? "") ||
    lines !== (record?.lines ?? lines);
  const guard = useUnsavedGuard(dirty, {
    title: "Discard this demo record?",
    description: "Nothing here is saved anywhere; the Lab simply forgets it.",
  });

  const resetLine = () => {
    setEditingKey(null);
    setDescription("");
    setAccountId(null);
    setOption("none");
    quantity.set("1");
    rate.reset();
    setLineError(null);
  };

  const submitLine = () => {
    if (description.trim() === "") return setLineError("Describe the line.");
    if (!accountId) return setLineError("Choose an account.");
    if (quantity.error || !quantity.value)
      return setLineError("Enter a quantity.");
    if (rate.error || !rate.value) return setLineError("Enter an amount.");
    const line: DemoLine = {
      key: editingKey ?? localKey("demo-line"),
      description: description.trim(),
      accountId,
      accountLabel: accountLabel(accountId),
      quantity: quantity.value,
      rate: rate.value,
      option,
      amount: roundDecimal(multiplyDecimals(quantity.value, rate.value), 2),
    };
    setLines((current) =>
      editingKey
        ? current.map((l) => (l.key === editingKey ? line : l))
        : [...current, line],
    );
    setErrors((current) => ({ ...current, lines: undefined }));
    resetLine();
  };

  const columns: LineItemColumn<DemoLine>[] = [
    {
      key: "description",
      header: "Description",
      render: (line) => line.description,
    },
    { key: "account", header: "Account", render: (line) => line.accountLabel },
    {
      key: "quantity",
      header: "Qty",
      numeric: true,
      width: "6rem",
      render: (line) => line.quantity,
    },
    {
      key: "rate",
      header: "Rate",
      numeric: true,
      width: "9rem",
      render: (line) => formatMoney(line.rate),
    },
    {
      key: "option",
      header: "Option",
      width: "8rem",
      render: (line) => optionLabel(line.option),
    },
    {
      key: "amount",
      header: `Amount (${DEMO_CURRENCY})`,
      numeric: true,
      width: "10rem",
      render: (line) => formatMoney(line.amount),
    },
  ];

  const save = () => {
    const next: typeof errors = {};
    if (reference.trim() === "") next.reference = "Enter a reference.";
    if (name.trim() === "") next.name = "Enter a name.";
    if (!date) next.date = "Choose a date.";
    if (!partyId) next.partyId = "Choose a party.";
    if (lines.length === 0) next.lines = "Add at least one line.";
    setErrors(next);
    setFailure(null);
    if (Object.keys(next).length) return;
    run(async () => {
      // A save in the Lab is local and instant; the pending state still runs so
      // the duplicate-submit guard behaves exactly as it does against the API.
      await Promise.resolve();
      onSave({
        id: record?.id ?? localKey("demo-record"),
        reference: reference.trim(),
        name: name.trim(),
        date,
        status,
        partyId,
        notes: notes.trim(),
        lines,
        amount: total,
      });
    });
  };

  return (
    <FormPage
      title={editing ? `Edit ${record?.reference}` : "New demo record"}
      subtitle="Fictional data. This is the approved create/edit pattern: record details, a line-item form, then the review table."
      back={{ label: "Demo records", onSelect: () => guard.request(onCancel) }}
      notice={failure ? <InlineNotice tone="danger" title={failure} /> : null}
      actions={
        <FormActions
          aside={
            lines.length ? (
              <span>
                {lines.length} {lines.length === 1 ? "line" : "lines"} ·{" "}
                {formatMoney(total)} {DEMO_CURRENCY}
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
            {pending ? "Saving…" : editing ? "Save changes" : "Save record"}
          </Button>
        </FormActions>
      }
    >
      <FormSection title="Record details">
        <FormRow columns={3}>
          <TextInput
            label="Reference"
            value={reference}
            onChange={(value) => {
              setReference(value);
              setErrors((current) => ({ ...current, reference: undefined }));
            }}
            required
            maxLength={20}
            error={errors.reference ?? null}
            className="field--narrow"
          />
          <DateInput
            label="Date"
            value={date}
            onChange={(value) => {
              setDate(value);
              setErrors((current) => ({ ...current, date: undefined }));
            }}
            required
            error={errors.date ?? null}
            className="field--narrow"
          />
          <SelectInput
            label="Status"
            value={status}
            onChange={(value) => setStatus((value ?? "draft") as DemoStatus)}
            options={statusOptions}
          />
        </FormRow>
        <FormRow columns={2}>
          <TextInput
            label="Name"
            value={name}
            onChange={(value) => {
              setName(value);
              setErrors((current) => ({ ...current, name: undefined }));
            }}
            required
            maxLength={120}
            error={errors.name ?? null}
          />
          <EntityPicker
            label="Party"
            value={partyId}
            options={demoParties}
            onChange={(id) => {
              setPartyId(id);
              setErrors((current) => ({ ...current, partyId: undefined }));
            }}
            placeholder="Search parties"
            required
            error={errors.partyId ?? null}
            emptyState="No matching party"
          />
        </FormRow>
        <FormRow columns={1}>
          <TextArea
            label="Notes"
            value={notes}
            onChange={setNotes}
            rows={2}
            maxLength={500}
          />
        </FormRow>
      </FormSection>

      <FormSection
        title="Line items"
        description="Add a line, then review it in the table. Edit loads a line back into this form; Remove takes it out."
      >
        <LineItemForm
          title="Add item"
          editing={editingKey !== null}
          onSubmit={submitLine}
          onCancelEdit={resetLine}
          disabled={pending}
          error={lineError}
        >
          <FormRow columns={2}>
            <TextInput
              label="Description"
              value={description}
              onChange={(value) => {
                setDescription(value);
                setLineError(null);
              }}
              required
              maxLength={120}
            />
            <EntityPicker
              label="Account"
              value={accountId}
              options={demoAccounts}
              onChange={(id) => {
                setAccountId(id);
                setLineError(null);
              }}
              placeholder="Code or name"
              required
              emptyState="No matching account"
            />
          </FormRow>
          <FormRow columns={4}>
            <DecimalInput
              label="Quantity"
              value={quantity.text}
              onChange={quantity.onChange}
              error={quantity.error}
              scale={4}
              required
              className="field--narrow"
            />
            <MoneyInput
              label="Rate"
              value={rate.text}
              onChange={rate.onChange}
              error={rate.error}
              currency={DEMO_CURRENCY}
              required
              className="field--narrow"
            />
            <SelectInput
              label="Option"
              value={option}
              onChange={(value) => setOption(value ?? "none")}
              options={demoLineOptions}
            />
            <div className="field field--readout">
              <span className="field__label">Amount</span>
              <span className="field__readout num">
                {formatMoney(
                  roundDecimal(
                    multiplyDecimals(quantity.value ?? "0", rate.value ?? "0"),
                    2,
                  ),
                )}
              </span>
            </div>
          </FormRow>
        </LineItemForm>

        <LineItemTable
          label="Demo line items"
          columns={columns}
          lines={lines}
          lineKey={(line) => line.key}
          editingKey={editingKey}
          onEdit={(line) => {
            setEditingKey(line.key);
            setDescription(line.description);
            setAccountId(line.accountId);
            setOption(line.option);
            quantity.set(line.quantity);
            rate.set(line.rate);
            setLineError(null);
          }}
          onRemove={(line) => {
            setLines((current) => current.filter((l) => l.key !== line.key));
            if (editingKey === line.key) resetLine();
          }}
          disabled={pending}
          empty="No lines yet. Add the first item above."
          footer={
            <tr>
              <td />
              <td colSpan={5}>Total</td>
              <td className="num">{formatMoney(total)}</td>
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
            label="Demo totals"
            rows={[
              { label: "Lines", value: String(lines.length) },
              {
                label: `Total (${DEMO_CURRENCY})`,
                value: formatMoney(total),
                strong: true,
              },
            ]}
          />
        ) : null}
      </FormSection>
      {guard.dialog}
    </FormPage>
  );
}
