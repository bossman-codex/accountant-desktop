import { useMemo, useState } from "react";
import { localKey } from "../ui/focus";
import { multiplyDecimals, roundDecimal } from "../ui/decimal";
import { formatAccounting, parseRow, sumValues, toTsv } from "../ui/sheet/parse";
import { SheetGrid } from "../ui/sheet/SheetGrid";
import type { LookupOption, SheetColumn, SheetRow } from "../ui/sheet/types";

// Fictional chart of accounts and customers for the Lab only.
const ACCOUNTS: LookupOption[] = [
  ["1000", "Cash on hand"],
  ["1010", "Bank — main current"],
  ["1100", "Trade receivables"],
  ["1200", "Inventory"],
  ["2000", "Trade payables"],
  ["2100", "VAT payable"],
  ["2110", "WHT payable"],
  ["3000", "Share capital"],
  ["4000", "Sales revenue"],
  ["4100", "Service income"],
  ["5000", "Cost of sales"],
  ["6000", "Rent"],
  ["6100", "Salaries and wages"],
  ["6200", "Diesel and generator"],
  ["6300", "Bank charges"],
].map(([code, name]) => ({ id: `acc-${code}`, label: `${code} — ${name}`, match: [code!, name!] }));

const CUSTOMERS: LookupOption[] = [
  ["C001", "Adaeze Foods Ltd"],
  ["C002", "Lekki Pharmacy"],
  ["C003", "Okafor & Sons"],
  ["C004", "Kano Textiles"],
].map(([code, name]) => ({ id: `cus-${code}`, label: `${code} — ${name}`, match: [code!, name!] }));

const JOURNAL_COLUMNS: SheetColumn[] = [
  { key: "voucher", header: "Voucher", type: "text", width: 90, required: true, maxLength: 30 },
  { key: "date", header: "Date", type: "date", width: 100, required: true },
  { key: "account", header: "Account", type: "lookup", width: 220, required: true, options: ACCOUNTS },
  { key: "description", header: "Description", type: "text", width: 260, maxLength: 200 },
  { key: "debit", header: "Debit (NGN)", type: "money", width: 130, total: true },
  { key: "credit", header: "Credit (NGN)", type: "money", width: 130, total: true },
];

const INVOICE_COLUMNS: SheetColumn[] = [
  { key: "date", header: "Date", type: "date", width: 100, required: true },
  { key: "customer", header: "Customer", type: "lookup", width: 190, required: true, options: CUSTOMERS },
  { key: "reference", header: "Reference", type: "text", width: 100 },
  { key: "description", header: "Description", type: "text", width: 170 },
  { key: "account", header: "Income account", type: "lookup", width: 190, required: true, options: ACCOUNTS },
  { key: "qty", header: "Qty", type: "number", width: 70, scale: 4, required: true },
  { key: "price", header: "Unit price", type: "money", width: 120, scale: 2, required: true },
  {
    key: "vat",
    header: "Tax",
    type: "select",
    width: 110,
    options: [
      { value: "none", label: "No tax" },
      { value: "vat-7.5", label: "VAT 7.5%" },
    ],
  },
  {
    key: "amount",
    header: "Amount (preview)",
    type: "computed",
    width: 130,
    total: true,
    format: "money",
    compute: (v) => (v.qty && v.price ? roundDecimal(multiplyDecimals(v.qty, v.price), 2) : ""),
  },
];

const row = (cells: Record<string, string>): SheetRow => ({ id: localKey("row"), cells });

const journalSample = (): SheetRow[] => [
  row({ voucher: "JV-001", date: "01/09/2026", account: "6000", description: "September office rent", debit: "450,000.00", credit: "" }),
  row({ voucher: "JV-001", date: "01/09/2026", account: "1010", description: "September office rent", debit: "", credit: "450,000.00" }),
  row({ voucher: "JV-002", date: "03/09/2026", account: "6200", description: "Diesel for generator", debit: "86,500", credit: "" }),
  row({ voucher: "JV-002", date: "03/09/2026", account: "Cash on hand", description: "Diesel for generator", debit: "", credit: "86,500" }),
  row({ voucher: "JV-003", date: "05/09/2026", account: "6300", description: "Bank charges", debit: "₦2,150.75", credit: "" }),
  row({ voucher: "JV-003", date: "05/09/2026", account: "1010", description: "Bank charges", debit: "", credit: "2,150.57" }),
];

const invoiceSample = (): SheetRow[] => [
  row({ date: "02/09/2026", customer: "C001", reference: "INV-1001", description: "Bags of rice", account: "4000", qty: "40", price: "62,000", vat: "VAT 7.5%" }),
  row({ date: "02/09/2026", customer: "C001", reference: "INV-1001", description: "Delivery", account: "4100", qty: "1", price: "15,000", vat: "No tax" }),
  row({ date: "04/09/2026", customer: "Lekki Pharmacy", reference: "INV-1002", description: "Consulting", account: "4100", qty: "12.5", price: "18,000", vat: "VAT 7.5%" }),
  row({ date: "31/09/2026", customer: "C009", reference: "INV-1003", description: "Pasted with two mistakes", account: "4000", qty: "3", price: "9,500", vat: "" }),
];

/** Journal data as it would look copied out of an Excel workbook. */
export const EXCEL_JOURNAL_TSV = toTsv([
  ["JV-010", "10/09/2026", "6100", "September salaries", "1,250,000.00", ""],
  ["JV-010", "10/09/2026", "2110", "PAYE withheld", "", "187,500.00"],
  ["JV-010", "10/09/2026", "1010", "Net salaries paid", "", "1,062,500.00"],
  ["JV-011", "12/09/2026", "1100", "Invoice Kano Textiles", "537,500.00", ""],
  ["JV-011", "12/09/2026", "4000", "Invoice Kano Textiles", "", "500,000.00"],
  ["JV-011", "12/09/2026", "2100", "VAT on sales", "", "37,500.00"],
]);

const manyRows = (count: number): SheetRow[] => {
  const out: SheetRow[] = [];
  for (let i = 0; i < count; i++) {
    const day = String((i % 28) + 1).padStart(2, "0");
    const pair = Math.floor(i / 2);
    const amount = `${(pair * 37) % 900 + 100},${String((pair * 13) % 1000).padStart(3, "0")}.00`;
    const voucher = `JV-${String(pair + 100).padStart(4, "0")}`;
    out.push(row({ voucher, date: `${day}/09/2026`, account: i % 2 ? "1010" : "6200", description: `Imported line ${i + 1}`, debit: i % 2 ? "" : amount, credit: i % 2 ? amount : "" }));
  }
  return out;
};

export function SheetSection() {
  const [kind, setKind] = useState<"journal" | "invoices">("journal");
  const [journal, setJournal] = useState<SheetRow[]>(journalSample);
  const [invoices, setInvoices] = useState<SheetRow[]>(invoiceSample);
  const [copied, setCopied] = useState(false);

  // Per-voucher balance check: the kind of footer a journal sheet needs.
  const journalCheck = useMemo(() => {
    const byVoucher = new Map<string, { debit: string[]; credit: string[] }>();
    for (const r of journal) {
      const p = parseRow(JOURNAL_COLUMNS, r);
      if (p.blank) continue;
      const key = p.values.voucher ?? "(no voucher)";
      const entry = byVoucher.get(key) ?? { debit: [], credit: [] };
      if (p.values.debit) entry.debit.push(p.values.debit);
      if (p.values.credit) entry.credit.push(`-${p.values.credit}`);
      byVoucher.set(key, entry);
    }
    const out = [...byVoucher].map(([voucher, e]) => ({ voucher, difference: sumValues([...e.debit, ...e.credit]) }));
    return { unbalanced: out.filter((v) => !/^-?0\.00$/.test(v.difference)), count: out.length };
  }, [journal]);

  const copySample = async () => {
    try {
      await navigator.clipboard.writeText(EXCEL_JOURNAL_TSV);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };

  return (
    <section className="lab-sheet" aria-label="Sheet grid">
      <div className="lab-sheet__bar">
        <div className="lab-sheet__switch" role="radiogroup" aria-label="Sample sheet">
          <button type="button" role="radio" aria-checked={kind === "journal"} className="btn btn--sm" onClick={() => setKind("journal")}>
            Journal
          </button>
          <button type="button" role="radio" aria-checked={kind === "invoices"} className="btn btn--sm" onClick={() => setKind("invoices")}>
            Sales invoices
          </button>
        </div>
        {kind === "journal" ? (
          <>
            <button type="button" className="btn btn--secondary btn--sm" onClick={copySample}>
              {copied ? "Copied — click a cell and press Ctrl+V" : "Copy Excel sample"}
            </button>
            <button type="button" className="btn btn--secondary btn--sm" onClick={() => setJournal(manyRows(2000))}>
              Load 2,000 rows
            </button>
          </>
        ) : null}
        <button type="button" className="btn btn--ghost btn--sm" onClick={() => (kind === "journal" ? setJournal(journalSample()) : setInvoices(invoiceSample()))}>
          Reset
        </button>
        <span className="lab-sheet__hint">
          Type to replace · F2 edit · Ctrl+C / Ctrl+V with Excel · Ctrl+D fill down · Ctrl+Z undo · right-click for rows
        </span>
      </div>
      {kind === "journal" ? (
        <SheetGrid
          key="journal"
          label="Journal sheet"
          columns={JOURNAL_COLUMNS}
          rows={journal}
          onChange={setJournal}
          height="calc(100vh - 210px)"
          status={
            journalCheck.count === 0 ? null : journalCheck.unbalanced.length ? (
              <span className="sheet__status-errors">
                {journalCheck.unbalanced.length === 1 ? "1 voucher does not balance: " : `${journalCheck.unbalanced.length} vouchers do not balance: `}
                {journalCheck.unbalanced
                  .slice(0, 3)
                  .map((v) => `${v.voucher} out by ${formatAccounting(v.difference)}`)
                  .join(" · ")}
                {journalCheck.unbalanced.length > 3 ? " …" : ""}
              </span>
            ) : (
              <span className="sheet__status-ok">All {journalCheck.count} vouchers balance</span>
            )
          }
        />
      ) : (
        <SheetGrid key="invoices" label="Sales invoice sheet" columns={INVOICE_COLUMNS} rows={invoices} onChange={setInvoices} height="calc(100vh - 210px)" />
      )}
    </section>
  );
}
