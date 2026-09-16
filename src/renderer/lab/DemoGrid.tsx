// Shared TransactionGrid configuration for the Lab. The derived amount and
// total are decimal-safe demonstration values only; they are not accounting
// logic and live in the Lab, not in the grid.
import { formatMoney, multiplyDecimals, parseDecimal, roundDecimal, sumDecimals } from "../ui/decimal";
import type { GridColumn, GridRow } from "../ui/grid/types";
import { TransactionGrid } from "../ui/grid/TransactionGrid";
import { DEMO_CURRENCY, blankLine, demoAccounts, demoLineOptions, type DemoLine } from "./demo-data";

export function demoColumns(options: { accountsLoading?: boolean } = {}): GridColumn<DemoLine>[] {
  return [
    { kind: "text", key: "description", header: "Description", required: true, placeholder: "Line description" },
    {
      kind: "entity",
      key: "account",
      header: "Account",
      required: true,
      options: demoAccounts,
      loading: options.accountsLoading,
      placeholder: "Choose account",
      width: "15rem",
    },
    { kind: "decimal", key: "quantity", header: "Qty", width: "5rem", scale: 4, allowZero: false, required: true },
    { kind: "money", key: "rate", header: "Rate", width: "7.5rem", currency: DEMO_CURRENCY, required: true },
    { kind: "select", key: "option", header: "Option", width: "7rem", options: demoLineOptions },
    {
      kind: "display",
      key: "amount",
      header: "Amount",
      width: "7.5rem",
      numeric: true,
      render: (values) => formatMoney(values.amount || null),
    },
  ];
}

/** Recomputes the display-only amount for a line: quantity × rate, 2 dp. */
export function deriveLine(values: DemoLine): DemoLine {
  const quantity = parseDecimal(values.quantity, { allowNegative: true });
  const rate = parseDecimal(values.rate, { allowNegative: true });
  const amount =
    quantity.ok && rate.ok ? roundDecimal(multiplyDecimals(quantity.value, rate.value), 2) : "";
  return values.amount === amount ? values : { ...values, amount };
}

export function deriveRows(rows: GridRow<DemoLine>[]): GridRow<DemoLine>[] {
  return rows.map((row) => {
    const values = deriveLine(row.values);
    return values === row.values ? row : { ...row, values };
  });
}

export function demoTotal(rows: readonly GridRow<DemoLine>[]): string {
  return sumDecimals(rows.map((row) => row.values.amount).filter((amount) => amount !== ""));
}

/** Generic, neutral validation for the demo: required cells and decimals. */
export function validateDemoRows(rows: GridRow<DemoLine>[]): GridRow<DemoLine>[] {
  return rows.map((row) => {
    const errors: Partial<Record<keyof DemoLine, string>> = {};
    if (row.values.description.trim() === "") errors.description = "Required.";
    if (!row.values.account) errors.account = "Required.";
    const quantity = parseDecimal(row.values.quantity, { scale: 4, allowZero: false });
    if (!quantity.ok) errors.quantity = "Invalid decimal value.";
    const rate = parseDecimal(row.values.rate, { scale: 2 });
    if (!rate.ok) errors.rate = "Invalid decimal value.";
    return { ...row, errors: Object.keys(errors).length ? errors : undefined, rowError: undefined };
  });
}

export function clearDemoErrors(rows: GridRow<DemoLine>[]): GridRow<DemoLine>[] {
  return rows.map((row) => ({ ...row, errors: undefined, rowError: undefined }));
}

export interface DemoGridProps {
  rows: GridRow<DemoLine>[];
  onChange: (rows: GridRow<DemoLine>[]) => void;
  accountsLoading?: boolean;
  maxHeight?: string;
}

export function DemoGrid({ rows, onChange, accountsLoading, maxHeight }: DemoGridProps) {
  return (
    <TransactionGrid<DemoLine>
      label="Demo lines"
      columns={demoColumns({ accountsLoading })}
      rows={rows}
      onChange={(next) => onChange(deriveRows(next))}
      createRow={blankLine}
      maxHeight={maxHeight}
      minWidth="920px"
      footer={
        <>
          <span>Demo total (display only, not accounting logic)</span>
          <span className="grid__total mono">
            {DEMO_CURRENCY} {formatMoney(demoTotal(rows))}
          </span>
        </>
      }
    />
  );
}
