import { useState, type ReactNode } from "react";
import { Button } from "../components/Button";
import { EmptyState } from "../components/EmptyState";
import { InlineNotice } from "../components/InlineNotice";
import { StatusBadge } from "../components/StatusBadge";
import { ConfirmationDialog } from "../ui/ConfirmationDialog";
import { DataTable, type DataTableColumn } from "../ui/DataTable";
import { DateInput, formatDateDisplay } from "../ui/DateInput";
import { DecimalInput, type DecimalValue } from "../ui/DecimalInput";
import { Dialog } from "../ui/Dialog";
import { EntityPicker, type EntityOption } from "../ui/EntityPicker";
import type { GridRow } from "../ui/grid/types";
import { newGridRow } from "../ui/grid/TransactionGrid";
import { MoneyInput, type MoneyValue } from "../ui/MoneyInput";
import { SelectInput } from "../ui/SelectInput";
import { ErrorState, LoadingState } from "../ui/states";
import { TextInput } from "../ui/TextInput";
import {
  DEMO_CURRENCY,
  blankLine,
  demoAccounts,
  demoLineOptions,
  initialDemoRecords,
  type DemoLine,
} from "./demo-data";
import { clearDemoErrors, DemoGrid, validateDemoRows } from "./DemoGrid";

function Example({ title, children, note }: { title: string; children: ReactNode; note?: string }) {
  return (
    <section className="lab-example" aria-label={title}>
      <h3 className="lab-example__title">{title}</h3>
      {note ? <p className="lab-example__note">{note}</p> : null}
      <div className="lab-example__body">{children}</div>
    </section>
  );
}

function Contract({ value }: { value: DecimalValue }) {
  return (
    <dl className="meta-list lab-contract">
      <dt>text</dt>
      <dd className="mono">{JSON.stringify(value.text)}</dd>
      <dt>value</dt>
      <dd className="mono">{JSON.stringify(value.value)}</dd>
      <dt>error</dt>
      <dd className="mono">{JSON.stringify(value.error)}</dd>
    </dl>
  );
}

/* ---- Inputs & validation --------------------------------------------- */
export function InputsSection() {
  const [text, setText] = useState("");
  const [money, setMoney] = useState<MoneyValue>({ text: "1000.01", value: "1000.01", error: null });
  const [signed, setSigned] = useState<MoneyValue>({ text: "", value: null, error: null });
  const [quantity, setQuantity] = useState<DecimalValue>({ text: "2.5", value: "2.5", error: null });
  const [date, setDate] = useState("2026-09-15");
  const [option, setOption] = useState<string | null>("none");
  const [errors, setErrors] = useState<Record<string, string | undefined>>({});

  const validate = () =>
    setErrors({
      text: text.trim() ? undefined : "Enter a description.",
      money: money.value && money.value !== "0.00" ? undefined : "Enter an amount greater than zero.",
      date: date ? undefined : "Choose a date.",
      option: option && option !== "none" ? undefined : "Choose an option other than None.",
    });

  return (
    <div className="lab-grid">
      <Example title="Text and date" note="Labels, required marker, help text and inline errors under the affected control.">
        <div className="field-row field-row--fixed">
          <TextInput label="Description" value={text} onChange={setText} required error={errors.text} help="Plain text." />
          <DateInput label="Date" value={date} onChange={setDate} required error={errors.date} help={date ? `Displays as ${formatDateDisplay(date)}; value is ${date}.` : "Value is an empty string."} />
          <SelectInput label="Option" value={option} onChange={setOption} options={demoLineOptions} error={errors.option} />
        </div>
        <div className="btn-row">
          <Button variant="secondary" size="sm" onClick={validate}>
            Validate (demo)
          </Button>
          <Button variant="ghost" size="sm" onClick={() => setErrors({})}>
            Clear errors
          </Button>
        </div>
      </Example>

      <Example title="Money" note={`Exact decimal text; padded to two places on blur. Currency ${DEMO_CURRENCY} is the ISO test code, not real money.`}>
        <div className="field-row field-row--fixed">
          <MoneyInput label="Amount" currency={DEMO_CURRENCY} value={money.text} onChange={setMoney} required error={errors.money} help="Negative values are refused here." />
          <MoneyInput label="Signed amount" currency={DEMO_CURRENCY} value={signed.text} onChange={setSigned} allowNegative allowZero={false} help="Negative allowed; zero refused." />
        </div>
        <div className="lab-contracts">
          <Contract value={money} />
          <Contract value={signed} />
        </div>
      </Example>

      <Example title="Decimal" note="Non-money numbers such as quantities and rates; up to four decimal places here.">
        <div className="field-row field-row--fixed">
          <DecimalInput label="Quantity" value={quantity.text} onChange={setQuantity} scale={4} allowZero={false} required />
        </div>
        <Contract value={quantity} />
      </Example>
    </div>
  );
}

/* ---- Entity picker ---------------------------------------------------- */
export function PickerSection() {
  const [value, setValue] = useState<string | null>("acct-a7e4");
  const [selected, setSelected] = useState<EntityOption | null>(demoAccounts[0] ?? null);
  const [loading, setLoading] = useState(false);
  const [extra, setExtra] = useState<EntityOption[]>([]);
  const [extraValue, setExtraValue] = useState<string | null>(null);
  const options = [...demoAccounts, ...extra];

  return (
    <div className="lab-grid">
      <Example title="Search and select" note="Type to filter by label or secondary text. Arrow keys move, Enter selects, Escape closes, Tab commits the highlighted match.">
        <div className="field-row field-row--fixed">
          <EntityPicker
            label="Account"
            value={value}
            options={demoAccounts}
            onChange={(id, option) => {
              setValue(id);
              setSelected(option);
            }}
            loading={loading}
            placeholder="Search accounts"
            help="Internal id stays hidden; only the label is shown."
          />
        </div>
        <dl className="meta-list lab-contract">
          <dt>display</dt>
          <dd>{selected?.label ?? "—"}</dd>
          <dt>internal value</dt>
          <dd className="mono">{JSON.stringify(value)}</dd>
        </dl>
        <div className="btn-row">
          <Button variant="secondary" size="sm" onClick={() => setLoading((v) => !v)}>
            {loading ? "Stop loading state" : "Show loading state"}
          </Button>
        </div>
      </Example>

      <Example title="Validation, disabled and empty action" note="The empty-state action is a slot for future flows; here it only adds a local demo option.">
        <div className="field-row field-row--fixed">
          <EntityPicker label="Required account" value={null} options={demoAccounts} onChange={() => undefined} required error="Choose an account." />
          <EntityPicker label="Disabled picker" value="acct-91c0" options={demoAccounts} onChange={() => undefined} disabled />
          <EntityPicker
            label="With empty action"
            value={extraValue}
            options={options}
            onChange={setExtraValue}
            placeholder="Type something new"
            emptyState="No demo option matches"
            emptyAction={{
              label: "Add as demo option",
              onSelect: (query) => {
                const id = `local-${extra.length + 1}`;
                setExtra((current) => [...current, { id, label: query, secondary: "Local demo" }]);
                setExtraValue(id);
              },
            }}
          />
        </div>
      </Example>
    </div>
  );
}

/* ---- Table states ----------------------------------------------------- */
interface Item {
  id: string;
  code: string;
  label: string;
  when: string;
  value: string;
}

const items: Item[] = initialDemoRecords.map((record) => ({
  id: record.id,
  code: record.reference,
  label: record.name,
  when: record.date,
  value: record.amount,
}));

const itemColumns: DataTableColumn<Item>[] = [
  { key: "code", header: "Code", value: (row) => row.code, sortable: true, width: "8rem" },
  { key: "label", header: "Label", value: (row) => row.label, sortable: true },
  { key: "when", header: "Date", value: (row) => row.when, render: (row) => formatDateDisplay(row.when), sortable: true, width: "8rem" },
  { key: "value", header: "Value", value: (row) => row.value, numeric: true, sortable: true, width: "8rem" },
];

export function TableSection() {
  const [mode, setMode] = useState<"data" | "loading" | "empty" | "error">("data");
  const [selected, setSelected] = useState<string | null>(null);
  const [activated, setActivated] = useState<string | null>(null);
  return (
    <div className="lab-grid">
      <Example title="Data table" note="Click or Arrow Up/Down to select; Enter or double-click activates. Headers sort. 30px rows.">
        <div className="btn-row">
          {(["data", "loading", "empty", "error"] as const).map((value) => (
            <Button key={value} variant={mode === value ? "primary" : "secondary"} size="sm" onClick={() => setMode(value)}>
              {value === "data" ? "Rows" : value[0]!.toUpperCase() + value.slice(1)}
            </Button>
          ))}
        </div>
        {mode === "error" ? (
          <ErrorState
            title="Demo items could not be loaded"
            description="This is a fictional failure shown in place of the table."
            onRetry={() => setMode("data")}
          />
        ) : (
          <DataTable
            label="Demo items"
            columns={itemColumns}
            rows={mode === "empty" ? [] : items}
            rowKey={(row) => row.id}
            selectedKey={selected}
            onSelect={setSelected}
            onActivate={setActivated}
            loading={mode === "loading"}
          />
        )}
        <p className="lab-example__note">
          Selected: <span className="mono">{selected ?? "none"}</span> · Last activated:{" "}
          <span className="mono">{activated ?? "none"}</span>
        </p>
      </Example>
    </div>
  );
}

/* ---- States ----------------------------------------------------------- */
export function StatesSection() {
  return (
    <div className="lab-grid">
      <Example title="Status badges" note="Tone plus text; never colour alone. Labels here are demo states.">
        <div className="btn-row">
          <StatusBadge tone="neutral">Draft</StatusBadge>
          <StatusBadge tone="info">Open</StatusBadge>
          <StatusBadge tone="success">Complete</StatusBadge>
          <StatusBadge tone="warning">Attention</StatusBadge>
          <StatusBadge tone="danger">Blocked</StatusBadge>
        </div>
      </Example>
      <Example title="Empty states">
        <EmptyState title="No demo items yet" text="Default size for workspaces." action={<Button variant="secondary" size="sm">Demo action</Button>} />
        <EmptyState title="Nothing to show" text="Compact size for table regions and panels." size="compact" />
      </Example>
      <Example title="Loading">
        <LoadingState />
        <LoadingState variant="block" label="Loading demo items…" />
      </Example>
      <Example title="Errors" note="Human-readable only: no stack traces, exception objects or raw codes.">
        <ErrorState variant="inline" title="Demo panel could not be loaded" onRetry={() => undefined} />
        <ErrorState title="Demo workspace unavailable" description="The fictional service did not respond. Try again in a moment." onRetry={() => undefined} />
        <InlineNotice tone="info" title="Inline notice (Phase 1)">
          Used for shell-level messages such as connectivity.
        </InlineNotice>
      </Example>
    </div>
  );
}

/* ---- Dialogs ---------------------------------------------------------- */
export function DialogsSection() {
  const [open, setOpen] = useState<"confirm" | "destructive" | "form" | null>(null);
  const [outcome, setOutcome] = useState("none");
  const [field, setField] = useState("");
  return (
    <div className="lab-grid">
      <Example title="Confirmation dialogs" note="Tab is trapped inside; Escape cancels; focus returns to the opening button. Destructive dialogs focus Cancel first.">
        <div className="btn-row">
          <Button variant="secondary" size="sm" onClick={() => setOpen("confirm")}>
            Open confirmation
          </Button>
          <Button variant="danger" size="sm" onClick={() => setOpen("destructive")}>
            Open destructive confirmation
          </Button>
          <Button variant="secondary" size="sm" onClick={() => setOpen("form")}>
            Open dialog with fields
          </Button>
        </div>
        <p className="lab-example__note">
          Last outcome: <span className="mono">{outcome}</span>
        </p>
      </Example>
      <ConfirmationDialog
        open={open === "confirm"}
        title="Apply demo change?"
        description="This only updates fictional Lab state."
        confirmLabel="Apply"
        onConfirm={() => {
          setOutcome("confirmed");
          setOpen(null);
        }}
        onCancel={() => {
          setOutcome("cancelled");
          setOpen(null);
        }}
      />
      <ConfirmationDialog
        open={open === "destructive"}
        title="Remove demo item?"
        description="The fictional item is removed from this Lab session only."
        confirmLabel="Remove"
        destructive
        onConfirm={() => {
          setOutcome("removed");
          setOpen(null);
        }}
        onCancel={() => {
          setOutcome("cancelled");
          setOpen(null);
        }}
      />
      <Dialog
        open={open === "form"}
        onClose={() => setOpen(null)}
        title="Demo dialog"
        description="A compact dialog hosting ordinary fields."
        size="md"
        footer={
          <>
            <Button variant="secondary" onClick={() => setOpen(null)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              onClick={() => {
                setOutcome(`saved "${field}"`);
                setOpen(null);
              }}
            >
              Save (demo)
            </Button>
          </>
        }
      >
        <div className="field-row">
          <TextInput label="Label" value={field} onChange={setField} required />
          <EntityPicker label="Account" value={null} options={demoAccounts} onChange={() => undefined} placeholder="Search accounts" />
        </div>
      </Dialog>
    </div>
  );
}

/* ---- Grid ------------------------------------------------------------- */
export function GridSection() {
  const [rows, setRows] = useState<GridRow<DemoLine>[]>(() => [
    newGridRow({ ...blankLine(), description: "Demo service", account: "acct-a7e4", quantity: "2", rate: "50.00", amount: "100.00" }),
    newGridRow({ ...blankLine(), description: "Demo support", account: "acct-91c0", quantity: "1", rate: "25.00", amount: "25.00" }),
  ]);
  const [loading, setLoading] = useState(false);
  return (
    <div className="lab-grid">
      <Example
        title="Transaction grid"
        note="Tab visits every control including Remove; Enter moves to the next editable cell, then the next row, and adds a row after the last cell. Escape only closes a picker. Arrow keys stay inside controls."
      >
        <DemoGrid rows={rows} onChange={setRows} accountsLoading={loading} />
        <div className="btn-row">
          <Button variant="secondary" size="sm" onClick={() => setRows(validateDemoRows(rows))}>
            Validate rows (demo)
          </Button>
          <Button variant="ghost" size="sm" onClick={() => setRows(clearDemoErrors(rows))}>
            Clear validation
          </Button>
          <Button variant="ghost" size="sm" onClick={() => setLoading((v) => !v)}>
            {loading ? "Stop picker loading" : "Show picker loading"}
          </Button>
        </div>
        <details className="reference">
          <summary>Emitted row values</summary>
          <pre className="lab-pre mono">{JSON.stringify(rows.map((row) => ({ key: row.key, ...row.values })), null, 2)}</pre>
        </details>
      </Example>
    </div>
  );
}
