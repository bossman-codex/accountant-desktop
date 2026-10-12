import { useMemo, useState } from "react";
import type {
  TaxOption,
  TradeDocumentInput,
  TradeKind,
} from "../../../shared/ledger.types";
import { useIdentity } from "../../app/identity";
import { useBranches } from "../../app/branches";
import { Button } from "../../components/Button";
import { InlineNotice } from "../../components/InlineNotice";
import { ConfirmationDialog } from "../../ui/ConfirmationDialog";
import { StatusBadge } from "../../components/StatusBadge";
import { DateInput } from "../../ui/DateInput";
import { DecimalInput } from "../../ui/DecimalInput";
import { EntityPicker } from "../../ui/EntityPicker";
import { MoneyInput } from "../../ui/MoneyInput";
import { SelectInput } from "../../ui/SelectInput";
import { TextArea } from "../../ui/TextArea";
import { TextInput } from "../../ui/TextInput";
import {
  LineItemTableEditor,
  type EditorColumn,
} from "../../ui/form/LineItemTableEditor";
import {
  useDecimalField,
  useSubmitGuard,
  useUnsavedGuard,
} from "../../ui/form/hooks";
import { localKey } from "../../ui/focus";
import {
  divideDecimals,
  multiplyDecimals,
  percentageOf,
  roundDecimal,
  subtractDecimals,
} from "../../ui/decimal";
import { describeMasterDataError } from "../../master-data/errors";
import { money, shortDate, sum, today, taxRateLabel } from "../format";
import { useDesktop, useOrgKey, useQuery, useReferenceData } from "../hooks";
import { isPeriodRefusal, type Refusal } from "../PeriodRefusal";

export interface TradeFormLabels {
  /** "Invoice" or "Bill". */
  document: string;
  /** "Customer" or "Supplier". */
  party: string;
  /** "Income account" or "Expense account". */
  account: string;
  /** "Unit price" or "Unit cost". */
  price: string;
  /** "Invoice no" or "Supplier bill no". */
  number: string;
  /** What the party's own document reference is called on the form. */
  reference: string;
  /** Register title, used for the back link. */
  back: string;
}

/**
 * One editable row. Values are held as the text the user typed and are only
 * previewed here; the accounting service recomputes every figure on save.
 *
 * `accountId` is a bill's expense account. A sales invoice carries none: the
 * service resolves the company's configured sales revenue account, so a normal
 * user never chooses a ledger account.
 */
interface DocumentLineDraft {
  key: string;
  /**
   * The catalogue item this line sells. The Products & Services catalogue does
   * not exist yet, so the column is present and the value is carried, but
   * nothing is invented: until the catalogue phase lands this is free text the
   * user may leave empty, and the description remains the line's own wording.
   */
  product: string;
  description: string;
  quantity: string;
  unitPrice: string;
  /** Per cent, as a person says it: "10" means ten per cent, never 0.10. */
  discountPercent: string;
  /** Money off this line, before tax. */
  discountAmount: string;
  accountId: string;
  taxOptionId: string;
}

/** Quantity x rate, before any discount. */
const lineGross = (line: { quantity: string; unitPrice: string }) =>
  roundDecimal(
    multiplyDecimals(line.quantity || "0", line.unitPrice || "0"),
    2,
  );

/**
 * What this line comes to before tax: gross less the discount. Tax is added by
 * the accounting service, which stays the authority on every stored figure;
 * this is the preview the person typing sees.
 */
const lineNet = (line: {
  quantity: string;
  unitPrice: string;
  discountAmount: string;
}) => {
  const gross = lineGross(line);
  const discount =
    line.discountAmount.trim() === "" ? "0" : line.discountAmount;
  const net = subtractDecimals(gross, discount);
  return net.startsWith("-") ? "0.00" : net;
};

const taxLabel = (option: TaxOption) =>
  `${option.taxCode}${option.rate ? ` · ${taxRateLabel(option.rate)}` : ""}`;

/** A quantity reads as "2", not "2.0000". */
/** A fresh, empty row. Discounts start at nothing, so nobody types a zero. */
const blankLine = (): DocumentLineDraft => ({
  key: localKey("line"),
  product: "",
  description: "",
  quantity: "1",
  unitPrice: "",
  discountPercent: "",
  discountAmount: "",
  accountId: "",
  taxOptionId: "",
});

const plainQuantity = (value: string) =>
  value.includes(".") ? value.replace(/\.?0+$/, "") : value;

/**
 * Creating a customer invoice (or a supplier bill): choose who it is for, say
 * when it is due, add what was sold one item at a time, check the total, save.
 * The document's own totals and tax are worked out by the accounting service
 * when it is saved; the amounts shown while typing are quantity × price only.
 */
export function TradeDocumentForm({
  kind,
  labels,
  onNewParty,
  onCancel,
  onSaved,
}: {
  kind: TradeKind;
  labels: TradeFormLabels;
  /** Offered when the party is missing; omitted without permission. */
  onNewParty?: (() => void) | undefined;
  onCancel: () => void;
  /** The document exists; `issued` says whether it also reached the books. */
  onSaved: (
    documentId: string | null,
    outcome: { issued: boolean; problem?: string; refusal?: Refusal },
  ) => void;
}) {
  const desktop = useDesktop();
  const orgKey = useOrgKey();
  const { activeMembership } = useIdentity();
  const { branches, selectedBranchId } = useBranches();
  const invoice = kind === "invoice";
  const refs = useReferenceData({
    accounts: true,
    customers: invoice,
    suppliers: !invoice,
  });
  const taxQuery = useQuery(
    desktop
      ? () => desktop.ledger.documents.taxOptions({ kind, onDate: today() })
      : null,
    `${orgKey}:tax-options:${kind}`,
  );
  const taxes = useMemo(() => taxQuery.data ?? [], [taxQuery.data]);
  const partyOptions = invoice ? refs.customerOptions : refs.supplierOptions;

  const [partyId, setPartyId] = useState<string | null>(null);
  const [documentDate, setDocumentDate] = useState(today());
  const [dueDate, setDueDate] = useState(today());
  const [reference, setReference] = useState("");
  const [notes, setNotes] = useState("");
  // One empty row to begin with, so the table is immediately usable rather than
  // asking the user to add a row before they can type anything.
  const [lines, setLines] = useState<DocumentLineDraft[]>(() => [blankLine()]);
  const [errors, setErrors] = useState<{
    partyId?: string;
    documentDate?: string;
    dueDate?: string;
    lines?: string;
  }>({});
  const [failure, setFailure] = useState<string | null>(null);
  const [confirmingIssue, setConfirmingIssue] = useState(false);
  const [action, setAction] = useState<"draft" | "issue" | null>(null);
  const { pending, run } = useSubmitGuard();

  // Rows are edited in place, so there is no separate "line being added".
  const [lineError, setLineError] = useState<string | null>(null);

  const dirty = lines.length > 0 || partyId !== null || reference.trim() !== "";
  const guard = useUnsavedGuard(dirty, {
    title: `Discard this ${labels.document.toLowerCase()}?`,
    description: "The items entered here have not been saved and will be lost.",
  });

  const gross = sum(lines.map(lineGross));
  const totalDiscount = sum(
    lines.map((line) =>
      line.discountAmount.trim() === "" ? "0" : line.discountAmount,
    ),
  );
  const net = sum(lines.map(lineNet));
  const discounted = totalDiscount !== "0" && totalDiscount !== "0.00";
  const party = invoice
    ? refs.customers.find((c) => c.id === partyId)
    : refs.suppliers.find((s) => s.id === partyId);
  const partyContact = party
    ? [
        party.email,
        party.phone,
        invoice
          ? (party as { billingAddress: string | null }).billingAddress
          : (party as { address: string | null }).address,
        party.currencyCode,
      ].filter((value): value is string => Boolean(value && value.trim()))
    : [];
  const taxed = lines.some((line) => line.taxOptionId);

  const addLine = () => {
    setLines((current) => [...current, blankLine()]);
    setErrors((current) => ({ ...current, lines: undefined }));
    setLineError(null);
  };

  const editCell = (key: string, changes: Partial<DocumentLineDraft>) => {
    setLines((current) =>
      current.map((line) =>
        line.key === key ? synchronise({ ...line, ...changes }, changes) : line,
      ),
    );
    setLineError(null);
  };

  /**
   * Keeps the two discount fields telling the same story. Whichever the user
   * just typed drives the other, so they can think in a percentage or in money
   * and never see the pair disagree. Both are previews: the accounting service
   * recomputes the real figures when the document is saved.
   */
  const synchronise = (
    line: DocumentLineDraft,
    changes: Partial<DocumentLineDraft>,
  ): DocumentLineDraft => {
    const gross = lineGross(line);
    const touchedPercent = "discountPercent" in changes;
    const touchedAmount = "discountAmount" in changes;
    const zeroGross = gross === "0.00" || gross === "0";

    if (touchedPercent) {
      const percent = line.discountPercent.trim();
      if (percent === "") return { ...line, discountAmount: "" };
      return {
        ...line,
        discountAmount: zeroGross ? "0.00" : percentageOf(gross, percent),
      };
    }
    if (touchedAmount) {
      const amount = line.discountAmount.trim();
      if (amount === "") return { ...line, discountPercent: "" };
      // Nothing to take a percentage of yet: the amount stands on its own.
      if (zeroGross) return line;
      const percent = divideDecimals(multiplyDecimals(amount, "100"), gross, 2);
      return { ...line, discountPercent: percent ?? line.discountPercent };
    }
    // Quantity or rate changed: a percentage discount follows the new gross.
    if (
      ("quantity" in changes || "unitPrice" in changes) &&
      line.discountPercent.trim() !== ""
    )
      return {
        ...line,
        discountAmount: zeroGross
          ? "0.00"
          : percentageOf(gross, line.discountPercent),
      };
    return line;
  };

  const removeLine = (line: DocumentLineDraft) =>
    setLines((current) => current.filter((l) => l.key !== line.key));

  /**
   * One invoice item per row, every field editable in place. A sales invoice has
   * no account column: the service resolves the company's configured sales
   * revenue account, so the person writing the invoice only says what was sold.
   */
  const editorColumns: EditorColumn<DocumentLineDraft>[] = [
    {
      key: "product",
      header: "Product / Service",
      width: "11rem",
      render: (line: DocumentLineDraft, index: number) => (
        <TextInput
          label={`Product or service, item ${index + 1}`}
          hideLabel
          value={line.product}
          onChange={(value) => editCell(line.key, { product: value })}
          placeholder="Optional"
          maxLength={200}
          disabled={pending}
        />
      ),
    },
    {
      key: "description",
      header: "Description",
      render: (line: DocumentLineDraft, index: number) => (
        <TextInput
          label={`Description, item ${index + 1}`}
          hideLabel
          value={line.description}
          onChange={(value) => editCell(line.key, { description: value })}
          placeholder="What is being charged for"
          maxLength={500}
          disabled={pending}
        />
      ),
    },
    ...(invoice
      ? []
      : [
          {
            key: "account",
            header: labels.account,
            width: "14rem",
            render: (line: DocumentLineDraft, index: number) => (
              <EntityPicker
                label={`${labels.account}, item ${index + 1}`}
                hideLabel
                value={line.accountId || null}
                options={refs.accountOptions}
                onChange={(id) => editCell(line.key, { accountId: id ?? "" })}
                placeholder="Account name"
                loading={refs.loading}
                emptyState="No matching account"
              />
            ),
          },
        ]),
    {
      key: "quantity",
      header: "Qty",
      width: "5rem",
      numeric: true,
      render: (line: DocumentLineDraft, index: number) => (
        <DecimalInput
          label={`Quantity, item ${index + 1}`}
          hideLabel
          value={line.quantity}
          onChange={(next) => editCell(line.key, { quantity: next.text })}
          scale={4}
          disabled={pending}
        />
      ),
    },
    {
      key: "rate",
      header: labels.price,
      width: "9rem",
      numeric: true,
      render: (line: DocumentLineDraft, index: number) => (
        <MoneyInput
          label={`${labels.price}, item ${index + 1}`}
          hideLabel
          value={line.unitPrice}
          onChange={(next) => editCell(line.key, { unitPrice: next.text })}
          disabled={pending}
        />
      ),
    },
    {
      key: "discountPercent",
      header: "Disc %",
      width: "6rem",
      numeric: true,
      render: (line: DocumentLineDraft, index: number) => (
        <DecimalInput
          label={`Discount percent, item ${index + 1}`}
          hideLabel
          value={line.discountPercent}
          onChange={(next) =>
            editCell(line.key, { discountPercent: next.text })
          }
          scale={2}
          placeholder="0"
          disabled={pending}
        />
      ),
    },
    {
      key: "discountAmount",
      header: "Disc amount",
      width: "9rem",
      numeric: true,
      render: (line: DocumentLineDraft, index: number) => (
        <MoneyInput
          label={`Discount amount, item ${index + 1}`}
          hideLabel
          value={line.discountAmount}
          onChange={(next) => editCell(line.key, { discountAmount: next.text })}
          placeholder="0.00"
          disabled={pending}
        />
      ),
    },
    {
      key: "tax",
      header: "Tax",
      width: "9rem",
      render: (line: DocumentLineDraft, index: number) => (
        <SelectInput
          label={`Tax, item ${index + 1}`}
          hideLabel
          value={line.taxOptionId}
          onChange={(value) => editCell(line.key, { taxOptionId: value ?? "" })}
          options={[
            { value: "", label: taxes.length ? "No tax" : "No tax options" },
            ...taxes.map((option) => ({
              value: option.id,
              label: `${option.name} (${taxLabel(option)})`,
            })),
          ]}
          disabled={pending}
        />
      ),
    },
    {
      key: "amount",
      header: "Amount",
      width: "10rem",
      numeric: true,
      // A preview of quantity x rate. The service works out the real figure,
      // including any tax, when the document is saved.
      render: (line: DocumentLineDraft) => (
        <span className="line-editor__amount">{money(lineNet(line))}</span>
      ),
    },
  ];

  const validate = () => {
    const next: typeof errors = {};
    if (!partyId) next.partyId = `Choose the ${labels.party.toLowerCase()}.`;
    if (!documentDate) next.documentDate = "Choose the issue date.";
    if (!dueDate) next.dueDate = "Choose the due date.";
    else if (documentDate && dueDate < documentDate)
      next.dueDate = "The due date cannot be before the issue date.";
    if (lines.length === 0)
      next.lines = `Add at least one item to this ${labels.document.toLowerCase()}.`;
    setErrors(next);
    setFailure(null);
    // Each row is checked in the order a reader scans the table, so the message
    // names the row and the field that needs attention.
    setLineError(null);
    for (const [index, line] of lines.entries()) {
      const position = `Item ${index + 1}`;
      if (line.description.trim() === "") {
        setLineError(`${position}: describe what is being charged.`);
        return false;
      }
      if (!invoice && !line.accountId) {
        setLineError(
          `${position}: choose the ${labels.account.toLowerCase()}.`,
        );
        return false;
      }
      if (!line.quantity.trim() || Number(line.quantity) <= 0) {
        setLineError(`${position}: enter a quantity.`);
        return false;
      }
      if (!line.unitPrice.trim()) {
        setLineError(`${position}: enter the ${labels.price.toLowerCase()}.`);
        return false;
      }
      const percent = line.discountPercent.trim();
      if (percent !== "" && (Number(percent) < 0 || Number(percent) > 100)) {
        setLineError(`${position}: a discount is between 0% and 100%.`);
        return false;
      }
      const amount = line.discountAmount.trim();
      if (amount !== "") {
        if (Number(amount) < 0) {
          setLineError(`${position}: a discount cannot be negative.`);
          return false;
        }
        if (Number(amount) > Number(lineGross(line))) {
          setLineError(
            `${position}: the discount is more than the item comes to.`,
          );
          return false;
        }
      }
    }
    return Object.keys(next).length === 0;
  };

  /** Saves the document; `issue` also sends it to the books straight away. */
  const save = (issue: boolean) => {
    if (!validate() || !desktop || !partyId) return;
    if (branches.length > 1 && !selectedBranchId) {
      setFailure(
        "Choose a branch from the top bar before saving this transaction.",
      );
      return;
    }
    // A discount changes what the sale is worth, and how that is carried in the
    // books is a decision the project owner has not yet made. The discount is
    // kept on the draft; issuing one waits for that decision rather than
    // silently posting a treatment nobody chose.
    if (issue && discounted) {
      setFailure(
        `This ${labels.document.toLowerCase()} has a discount, and how discounts are carried in the books has not been decided yet. It can be saved as a draft; issuing it is not available.`,
      );
      return;
    }
    const document: TradeDocumentInput = {
      ...(selectedBranchId ? { branchId: selectedBranchId } : {}),
      partyId,
      documentDate,
      dueDate,
      ...(reference.trim() ? { reference: reference.trim() } : {}),
      ...(notes.trim() ? { notes: notes.trim() } : {}),
      lines: lines.map((line) => ({
        description: line.description.trim(),
        quantity: line.quantity.trim(),
        unitPrice: line.unitPrice.trim(),
        // A sales invoice sends no account: the service resolves the company's
        // configured sales revenue account. A bill names its expense account.
        ...(invoice ? {} : { accountId: line.accountId }),
        // Both discount values travel: the percentage the user asked for, and
        // the money it came to. The service recomputes what the line is worth.
        ...(invoice && line.discountPercent.trim()
          ? { discountPercent: line.discountPercent.trim() }
          : {}),
        ...(invoice && line.discountAmount.trim()
          ? { discountAmount: line.discountAmount.trim() }
          : {}),
        ...(line.taxOptionId ? { taxOptionId: line.taxOptionId } : {}),
      })),
    };
    setAction(issue ? "issue" : "draft");
    run(async () => {
      const result = await desktop.ledger.documents.createBatch({
        kind,
        documents: [document],
      });
      if (!result.ok) {
        setAction(null);
        return setFailure(describeMasterDataError(result.error));
      }
      const row = result.data.results[0];
      if (!row || !row.ok) {
        setAction(null);
        return setFailure(
          row?.error?.message ??
            `The ${labels.document.toLowerCase()} was not saved.`,
        );
      }
      const id = row.data?.id ?? null;
      if (!issue || !id) return onSaved(id, { issued: false });

      // Issuing is the existing posting operation; the document already exists
      // as a draft, so a refusal is reported on the document itself.
      const posted = await desktop.ledger.documents.postBatch({
        kind,
        ids: [id],
      });
      const rowError = posted.ok ? posted.data.results[0]?.error : undefined;
      // An accounting-period refusal travels whole, so the document can explain
      // it rather than showing a bare sentence.
      const refusal: Refusal | undefined = !posted.ok
        ? isPeriodRefusal(posted.error)
          ? posted.error
          : undefined
        : rowError && isPeriodRefusal(rowError)
          ? rowError
          : undefined;
      const problem = !posted.ok
        ? describeMasterDataError(posted.error)
        : posted.data.results[0]?.ok
          ? undefined
          : (rowError?.message ??
            `The ${labels.document.toLowerCase()} was saved but not issued.`);
      onSaved(
        id,
        problem
          ? { issued: false, problem, ...(refusal ? { refusal } : {}) }
          : { issued: true },
      );
    });
  };

  return (
    <div className="page document">
      <div className="document__head">
        <button
          type="button"
          className="document__back"
          aria-label={labels.back}
          onClick={() => guard.request(onCancel)}
        >
          <span aria-hidden="true">← </span>
          {labels.back}
        </button>
        <div className="document__title-row">
          <div className="document__titles">
            <h1 className="document__title">
              New {labels.document.toLowerCase()}
            </h1>
            <p className="document__subtitle">
              {invoice
                ? "Create a customer invoice. Save it as a draft to finish later, or issue it now."
                : "Record a supplier bill. Save it as a draft to finish later, or issue it now."}
            </p>
          </div>
          <div className="document__head-actions">
            <Button
              variant="ghost"
              onClick={() => guard.request(onCancel)}
              disabled={pending}
            >
              Cancel
            </Button>
            <Button
              variant="secondary"
              onClick={() => save(false)}
              disabled={pending}
            >
              {pending && action === "draft" ? "Saving…" : "Save draft"}
            </Button>
            <Button
              variant="primary"
              onClick={() => validate() && setConfirmingIssue(true)}
              disabled={pending}
            >
              {pending && action === "issue"
                ? "Issuing…"
                : `Issue ${labels.document.toLowerCase()}`}
            </Button>
          </div>
        </div>
      </div>

      <div className="document__body">
        <div className="document__main">
          {/* ---- Who it is for ------------------------------------------- */}
          <section className="document__section" aria-label={labels.party}>
            <div className="document__section-head">
              <h2 className="document__section-title">{labels.party}</h2>
              {onNewParty ? (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={onNewParty}
                  disabled={pending}
                >
                  + New {labels.party.toLowerCase()}
                </Button>
              ) : null}
            </div>
            <div className="document__row document__row--party">
              <EntityPicker
                label={labels.party}
                hideLabel
                value={partyId}
                options={partyOptions}
                onChange={(id) => {
                  setPartyId(id);
                  setErrors((current) => ({ ...current, partyId: undefined }));
                }}
                placeholder={`Search or select ${labels.party.toLowerCase()}…`}
                required
                loading={refs.loading}
                error={errors.partyId ?? null}
                emptyState={
                  refs.truncated[invoice ? "customers" : "suppliers"]
                    ? `No match among the ${labels.party.toLowerCase()}s loaded here. There are more than this form holds.`
                    : `No matching ${labels.party.toLowerCase()}`
                }
                {...(onNewParty
                  ? {
                      emptyAction: {
                        label: `New ${labels.party.toLowerCase()}`,
                        onSelect: () => onNewParty(),
                      },
                    }
                  : {})}
              />
            </div>
            {party && partyContact.length ? (
              <p className="document__party-context">
                <span className="document__party-name">{party.name}</span>
                <span className="document__party-meta">
                  {partyContact.join(" · ")}
                </span>
              </p>
            ) : null}
          </section>

          {/* ---- When and what it refers to ------------------------------- */}
          <section
            className="document__section"
            aria-label={`${labels.document} details`}
          >
            <h2 className="document__section-title">
              {labels.document} details
            </h2>
            <div className="document__row document__row--details">
              <div className="field document__readout document__readout--compact">
                <span className="field__label">{labels.document} no</span>
                <span className="document__readout-value">Automatic</span>
                <span className="document__readout-note">
                  Assigned when saved
                </span>
              </div>
              <DateInput
                label="Issue date"
                value={documentDate}
                onChange={(value) => {
                  setDocumentDate(value);
                  setErrors((current) => ({
                    ...current,
                    documentDate: undefined,
                  }));
                }}
                required
                error={errors.documentDate ?? null}
              />
              <DateInput
                label="Due date"
                value={dueDate}
                onChange={(value) => {
                  setDueDate(value);
                  setErrors((current) => ({ ...current, dueDate: undefined }));
                }}
                required
                error={errors.dueDate ?? null}
              />
              <TextInput
                label={labels.reference}
                value={reference}
                onChange={setReference}
                maxLength={100}
                placeholder="Optional"
              />
              <div className="field document__readout">
                <span className="field__label">Currency</span>
                <span className="document__readout-value">
                  {activeMembership?.currencyCode ?? "—"}
                </span>
                <span className="document__readout-note">
                  The company's currency
                </span>
              </div>
            </div>
            <div className="document__row document__row--notes">
              <TextArea
                label="Notes"
                value={notes}
                onChange={setNotes}
                rows={2}
                maxLength={2000}
                placeholder="Shown on the document. Optional."
              />
            </div>
          </section>
        </div>

        {/* ---- What is being charged ------------------------------------ */}
        <section
          className="document__section document__section--items document__section--wide"
          aria-label="Items"
        >
          <div className="document__section-head">
            <h2 className="document__section-title">Items</h2>
            <span className="document__section-note">
              {lines.length
                ? `${lines.length} ${lines.length === 1 ? "item" : "items"} added`
                : "Add the first item below"}
            </span>
          </div>

          <LineItemTableEditor<DocumentLineDraft>
            label={`${labels.document} items`}
            columns={editorColumns}
            rows={lines}
            rowKey={(line) => line.key}
            onAdd={addLine}
            onRemove={removeLine}
            disabled={pending}
            canRemove={lines.length > 1}
            empty={
              <>
                <span className="line-items__empty-title">No items yet</span>
                Add the first item to start this {labels.document.toLowerCase()}
                .
              </>
            }
          />
          {lineError ? (
            <p className="field__error" role="status">
              {lineError}
            </p>
          ) : null}

          {errors.lines ? (
            <p className="field__error" role="status">
              {errors.lines}
            </p>
          ) : null}
        </section>

        {/* ---- Summary and the final action -------------------------------- */}
        <aside
          className="document__summary"
          aria-label={`${labels.document} summary`}
        >
          <div className="summary">
            <h2 className="summary__title">{labels.document} summary</h2>
            <dl className="summary__facts">
              <div>
                <dt>{labels.party}</dt>
                <dd>
                  {party ? (
                    party.name
                  ) : (
                    <span className="summary__pending">Not chosen yet</span>
                  )}
                </dd>
              </div>
              <div>
                <dt>Due date</dt>
                <dd>{dueDate ? shortDate(dueDate) : "—"}</dd>
              </div>
              <div>
                <dt>Currency</dt>
                <dd>{activeMembership?.currencyCode ?? "—"}</dd>
              </div>
            </dl>

            <div className="summary__amounts">
              <div className="summary__line">
                <span>{discounted ? "Gross subtotal" : "Subtotal"}</span>
                <span className="num">{money(gross)}</span>
              </div>
              {/* Discounts are never folded into the total alone. */}
              {discounted ? (
                <div className="summary__line">
                  <span>Discount</span>
                  <span className="num">{money(totalDiscount)}</span>
                </div>
              ) : null}
              <div className="summary__line">
                <span>Tax</span>
                <span className="summary__pending">
                  {taxed ? "Applied on save" : "None"}
                </span>
              </div>
              <div className="summary__total">
                <span>Total amount</span>
                <span className="num">{money(net)}</span>
              </div>
              {taxed ? (
                <p className="summary__note">
                  Tax is worked out by the accounting service, so the saved
                  total may be higher.
                </p>
              ) : null}
            </div>

            {failure ? <InlineNotice tone="danger" title={failure} /> : null}
            <p className="summary__note">
              <StatusBadge tone="neutral">Draft</StatusBadge> until you issue
              it.
            </p>
          </div>
        </aside>
      </div>
      <ConfirmationDialog
        open={confirmingIssue}
        title={`Issue this ${labels.document.toLowerCase()}?`}
        description={`${money(net)} plus any tax goes into the books straight away. An issued ${labels.document.toLowerCase()} cannot be edited; it is corrected by a credit note or a reversal.`}
        confirmLabel={`Issue ${labels.document.toLowerCase()}`}
        busy={pending}
        onConfirm={() => {
          setConfirmingIssue(false);
          save(true);
        }}
        onCancel={() => setConfirmingIssue(false)}
      />
      {guard.dialog}
    </div>
  );
}
