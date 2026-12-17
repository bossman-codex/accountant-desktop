import { BrowserWindow } from "electron";
import type { CustomerDocument } from "../shared/document.types";

/**
 * Renders a customer-facing document and turns it into PDF bytes.
 *
 * The renderer process never supplies markup: it asks for a document by kind
 * and id, main fetches the authoritative view model from the accounting
 * service, and the template below is the only HTML ever loaded. That keeps the
 * capability narrow — there is no way to ask this to execute arbitrary content,
 * and nothing financial is ever recomputed here.
 *
 * The page is loaded into an offscreen window with no node integration, from a
 * data: URL with no network access, so a document can never reach out.
 */

const escape = (value: string) =>
  value.replace(/[&<>"']/g, (c) =>
    c === "&"
      ? "&amp;"
      : c === "<"
        ? "&lt;"
        : c === ">"
          ? "&gt;"
          : c === '"'
            ? "&quot;"
            : "&#39;",
  );

/** Multi-line business text (an address) stays on its own lines. */
const lines = (value: string | null) =>
  value ? escape(value).split(/\r?\n/).join("<br>") : "";

/**
 * Money exactly as the books hold it, grouped for reading. The scale is the
 * service's; this never rounds, and never computes a figure of its own.
 */
function money(value: string): string {
  const negative = value.startsWith("-");
  const [whole = "0", fraction = ""] = value.replace("-", "").split(".");
  const cents = (fraction + "00").slice(0, 2);
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return `${negative ? "-" : ""}${grouped}.${cents}`;
}

/** "2" rather than "2.000000"; quantities are counts, not money. */
const quantity = (value: string) =>
  value.includes(".") ? value.replace(/\.?0+$/, "") : value;

const date = (value: string) => {
  if (!/^\d{4}-\d{2}-\d{2}/.test(value)) return "";
  const [y, m, d] = value.slice(0, 10).split("-").map(Number);
  return new Date(y!, m! - 1, d!).toLocaleDateString(undefined, {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
};

/**
 * Print-first styling: black on white, no shadows, no colour that fails in
 * monochrome. It is a business document, not a marketing page.
 */
const STYLES = `
  @page { size: A4; margin: 16mm; }
  * { box-sizing: border-box; }
  body {
    margin: 0;
    font: 11pt/1.45 -apple-system, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
    color: #111;
    -webkit-print-color-adjust: exact;
  }
  .head { display: flex; justify-content: space-between; gap: 24px; align-items: flex-start; }
  .company-name { font-size: 15pt; font-weight: 700; letter-spacing: -0.01em; }
  .company-meta, .meta-value, .party-value { font-size: 9.5pt; color: #333; }
  .doc-type { font-size: 20pt; font-weight: 700; letter-spacing: 0.06em; text-transform: uppercase; text-align: right; }
  .doc-number { font-size: 11pt; font-weight: 600; text-align: right; margin-top: 2px; }
  .rule { border: 0; border-top: 1.5px solid #111; margin: 14px 0 0; }
  .blocks { display: flex; gap: 36px; margin-top: 18px; }
  .block { flex: 1 1 0; min-width: 0; }
  .label { font-size: 8pt; letter-spacing: 0.08em; text-transform: uppercase; color: #555; margin-bottom: 4px; }
  .party-name { font-weight: 600; }
  table { width: 100%; border-collapse: collapse; margin-top: 22px; }
  th { font-size: 8pt; letter-spacing: 0.08em; text-transform: uppercase; color: #555; text-align: left;
       border-bottom: 1px solid #111; padding: 0 0 6px; }
  td { padding: 8px 0; border-bottom: 1px solid #ddd; vertical-align: top; font-size: 10pt; }
  .num { text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
  .totals { margin-top: 16px; margin-left: auto; width: 52%; }
  .totals div { display: flex; justify-content: space-between; padding: 5px 0; font-size: 10pt; }
  .totals .grand { border-top: 1.5px solid #111; margin-top: 4px; padding-top: 8px; font-size: 12pt; font-weight: 700; }
  .totals .due { border-top: 1px solid #ddd; font-weight: 600; }
  .notes { margin-top: 26px; font-size: 9.5pt; color: #333; white-space: pre-wrap; }
  .foot { margin-top: 30px; padding-top: 10px; border-top: 1px solid #ddd; font-size: 8.5pt; color: #555; }
  .draft { position: fixed; inset: 0; display: flex; align-items: center; justify-content: center;
           font-size: 90pt; font-weight: 800; color: rgba(0,0,0,0.08); transform: rotate(-24deg);
           letter-spacing: 0.1em; pointer-events: none; }
`;

function companyBlock(document: CustomerDocument): string {
  const c = document.company;
  const meta = [
    c.legalName && c.legalName !== c.name ? c.legalName : null,
    c.registrationNumber ? `RC ${c.registrationNumber}` : null,
    c.taxIdentificationNumber ? `TIN ${c.taxIdentificationNumber}` : null,
    c.email,
    c.phone,
  ].filter((value): value is string => Boolean(value));
  return `<div>
    <div class="company-name">${escape(c.name)}</div>
    ${c.address ? `<div class="company-meta">${lines(c.address)}</div>` : ""}
    ${meta.length ? `<div class="company-meta">${meta.map(escape).join(" &middot; ")}</div>` : ""}
  </div>`;
}

const field = (label: string, value: string) =>
  value
    ? `<div class="block"><div class="label">${label}</div><div class="meta-value">${value}</div></div>`
    : "";

function invoiceBody(
  d: Extract<CustomerDocument, { kind: "invoice" }>,
): string {
  const taxed = d.lines.some((line) => line.taxLabel);
  const branchMeta = d.branch
    ? [d.branch.address, d.branch.email, d.branch.phone].filter(
        (value): value is string => Boolean(value),
      )
    : [];
  return `
  ${d.branch ? `<div class="block" style="margin-bottom:14px"><div class="label">Issued by branch</div><div class="party-name">${escape(d.branch.name)}</div>${branchMeta.map((value) => `<div class="party-value">${value === d.branch?.address ? lines(value) : escape(value)}</div>`).join("")}</div>` : ""}
  <div class="blocks">
    <div class="block">
      <div class="label">Billed to</div>
      <div class="party-name">${escape(d.customer.name)}</div>
      ${d.customer.address ? `<div class="party-value">${lines(d.customer.address)}</div>` : ""}
      ${d.customer.email ? `<div class="party-value">${escape(d.customer.email)}</div>` : ""}
    </div>
    ${field("Invoice date", date(d.documentDate))}
    ${field("Due date", date(d.dueDate))}
    ${field("Reference", d.reference ? escape(d.reference) : "")}
  </div>
  <table>
    <thead><tr>
      <th>Description</th>
      <th class="num">Qty</th>
      <th class="num">Unit price</th>
      ${taxed ? '<th>Tax</th><th class="num">Tax amount</th>' : ""}
      <th class="num">Amount</th>
    </tr></thead>
    <tbody>
      ${d.lines
        .map(
          (line) => `<tr>
        <td>${escape(line.description)}</td>
        <td class="num">${escape(quantity(line.quantity))}</td>
        <td class="num">${money(line.unitPrice)}</td>
        ${taxed ? `<td>${line.taxLabel ? escape(line.taxLabel) : ""}</td><td class="num">${money(line.taxAmount)}</td>` : ""}
        <td class="num">${money(line.amount)}</td>
      </tr>`,
        )
        .join("")}
    </tbody>
  </table>
  <div class="totals">
    <div><span>Subtotal</span><span class="num">${money(d.totals.subtotal)}</span></div>
    <div><span>Tax</span><span class="num">${money(d.totals.taxTotal)}</span></div>
    <div class="grand"><span>Total ${escape(d.currencyCode)}</span><span class="num">${money(d.totals.total)}</span></div>
    <div><span>Amount paid</span><span class="num">${money(d.totals.amountPaid)}</span></div>
    <div class="due"><span>Balance due</span><span class="num">${money(d.totals.balanceDue)}</span></div>
  </div>
  ${d.notes ? `<div class="notes">${lines(d.notes)}</div>` : ""}
  ${d.isDraft ? '<div class="draft">DRAFT</div>' : ""}`;
}

function receiptBody(
  d: Extract<CustomerDocument, { kind: "receipt" }>,
): string {
  return `
  <div class="blocks">
    <div class="block">
      <div class="label">Received from</div>
      <div class="party-name">${escape(d.customer.name)}</div>
      ${d.customer.address ? `<div class="party-value">${lines(d.customer.address)}</div>` : ""}
    </div>
    ${field("Payment date", date(d.paymentDate))}
    ${field("Method", d.method ? escape(d.method) : "")}
    ${field("Reference", d.reference ? escape(d.reference) : "")}
  </div>
  <div class="totals" style="margin-top:22px">
    <div class="grand"><span>Amount received ${escape(d.currencyCode)}</span><span class="num">${money(d.amountReceived)}</span></div>
  </div>
  ${
    d.allocations.length
      ? `<table>
    <thead><tr>
      <th>Applied to invoice</th>
      <th class="num">Invoice date</th>
      <th class="num">Amount applied</th>
      <th class="num">Balance remaining</th>
    </tr></thead>
    <tbody>${d.allocations
      .map(
        (a) => `<tr>
        <td>${escape(a.invoiceNumber)}</td>
        <td class="num">${date(a.invoiceDate)}</td>
        <td class="num">${money(a.amountApplied)}</td>
        <td class="num">${money(a.balanceAfter)}</td>
      </tr>`,
      )
      .join("")}</tbody>
  </table>`
      : ""
  }
  <div class="foot">This receipt confirms that the payment above has been recorded. It is not a request for payment.</div>`;
}

/** The only HTML this capability will ever render. */
export function documentHtml(document: CustomerDocument): string {
  const title = document.kind === "invoice" ? "Invoice" : "Payment receipt";
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>${escape(title)} ${escape(document.number)}</title>
<style>${STYLES}</style></head>
<body>
  <div class="head">
    ${companyBlock(document)}
    <div>
      <div class="doc-type">${escape(title)}</div>
      <div class="doc-number">${escape(document.number)}</div>
    </div>
  </div>
  <hr class="rule">
  ${document.kind === "invoice" ? invoiceBody(document) : receiptBody(document)}
</body></html>`;
}

/** Runs `work` against an offscreen window holding the rendered document. */
async function withRendered<T>(
  document: CustomerDocument,
  work: (window: BrowserWindow) => Promise<T>,
): Promise<T> {
  const window = new BrowserWindow({
    show: false,
    webPreferences: {
      // A document is content, never code: no bridge, no node, no remote.
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
      // The template contains no scripts, so none are permitted to run.
      javascript: false,
    },
  });
  try {
    await window.loadURL(
      "data:text/html;charset=utf-8," +
        encodeURIComponent(documentHtml(document)),
    );
    return await work(window);
  } finally {
    window.destroy();
  }
}

export async function renderPdf(document: CustomerDocument): Promise<Buffer> {
  return withRendered(document, (window) =>
    window.webContents.printToPDF({
      pageSize: "A4",
      printBackground: true,
      // The template's own @page margin is the document's margin.
      margins: { top: 0, bottom: 0, left: 0, right: 0 },
    }),
  );
}

/** Opens the operating system's print dialog for this document alone. */
export async function printDocument(
  document: CustomerDocument,
): Promise<boolean> {
  return withRendered(
    document,
    (window) =>
      new Promise<boolean>((resolve) => {
        window.webContents.print(
          { silent: false, printBackground: true },
          (success) => resolve(success),
        );
      }),
  );
}
