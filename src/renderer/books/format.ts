import { addDecimals, formatMoney, parseDecimal } from "../ui/decimal";

// Presentation rules shared by every register, ledger and report
// (docs/erp-redesign.md §2). Values stay exact decimal text throughout.

export const isZero = (value: string | null | undefined): boolean =>
  !value || /^-?0*(\.0*)?$/.test(value);

export const isNegative = (value: string | null | undefined): boolean =>
  !!value && value.startsWith("-") && !isZero(value);

export const negate = (value: string): string =>
  isZero(value) ? "0" : value.startsWith("-") ? value.slice(1) : `-${value}`;

export const subtract = (a: string, b: string): string => addDecimals(a || "0", negate(b || "0"));

export const sum = (values: readonly (string | null | undefined)[]): string =>
  values.reduce<string>((total, value) => (value ? addDecimals(total, value) : total), "0");

/** Accounting display: 2 decimals, grouped, negatives in brackets. */
export function money(value: string | null | undefined): string {
  if (value === null || value === undefined || value === "") return "";
  const parsed = parseDecimal(value, { allowNegative: true });
  if (!parsed.ok) return value;
  const text = formatMoney(parsed.value.replace(/^-/, ""));
  return parsed.negative ? `(${text})` : text;
}

/** Debit/credit columns leave zero cells blank so the eye finds the amount. */
export const amount = (value: string | null | undefined): string => (isZero(value) ? "" : money(value));

/** Sign of a debit-minus-credit amount split into debit and credit columns. */
export function sides(debitMinusCredit: string): { debit: string; credit: string } {
  if (isZero(debitMinusCredit)) return { debit: "0", credit: "0" };
  return isNegative(debitMinusCredit)
    ? { debit: "0", credit: negate(debitMinusCredit) }
    : { debit: debitMinusCredit, credit: "0" };
}

export function shortDate(value: string | null | undefined): string {
  if (!value || !/^\d{4}-\d{2}-\d{2}/.test(value)) return "";
  const [year, month, day] = value.slice(0, 10).split("-").map(Number);
  return new Date(year!, month! - 1, day!).toLocaleDateString(undefined, { day: "2-digit", month: "short", year: "numeric" });
}

export const today = (): string => {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
};

export const monthBounds = (isoDate: string): { fromDate: string; toDate: string } => {
  const [year, month] = isoDate.split("-").map(Number);
  const last = new Date(year!, month!, 0).getDate();
  const mm = String(month).padStart(2, "0");
  return { fromDate: `${year}-${mm}-01`, toDate: `${year}-${mm}-${String(last).padStart(2, "0")}` };
};

export const SOURCE_LABELS: Record<string, string> = {
  manual_journal: "Journal",
  journal_reversal: "Reversal",
  invoice: "Invoice",
  bill: "Bill",
  payment: "Payment",
  expense: "Expense",
  payroll: "Payroll",
};

export const sourceLabel = (sourceType: string): string =>
  SOURCE_LABELS[sourceType] ?? sourceType.replace(/_/g, " ");
