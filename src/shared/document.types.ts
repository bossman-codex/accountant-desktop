import type { Result } from "./ipc.types";

/**
 * Customer-facing documents. These mirror the accounting service's own view
 * models: the books are the source, and nothing here is ever computed in the
 * desktop. Every figure arrives as exact decimal text and is only formatted.
 */
export interface DocumentCompany {
  name: string;
  legalName: string | null;
  address: string | null;
  email: string | null;
  phone: string | null;
  registrationNumber: string | null;
  taxIdentificationNumber: string | null;
}

export interface InvoiceDocument {
  kind: "invoice";
  company: DocumentCompany;
  branch: {
    name: string;
    address: string | null;
    email: string | null;
    phone: string | null;
  } | null;
  number: string;
  reference: string | null;
  status: string;
  isDraft: boolean;
  documentDate: string;
  dueDate: string;
  currencyCode: string;
  customer: { name: string; email: string | null; address: string | null };
  lines: Array<{
    description: string;
    quantity: string;
    unitPrice: string;
    taxLabel: string | null;
    taxAmount: string;
    amount: string;
  }>;
  totals: {
    subtotal: string;
    taxTotal: string;
    total: string;
    amountPaid: string;
    balanceDue: string;
  };
  notes: string | null;
  fileName: string;
}

export interface ReceiptDocument {
  kind: "receipt";
  company: DocumentCompany;
  number: string;
  paymentDate: string;
  currencyCode: string;
  customer: { name: string; email: string | null; address: string | null };
  method: string | null;
  reference: string | null;
  amountReceived: string;
  allocations: Array<{
    invoiceNumber: string;
    invoiceDate: string;
    amountApplied: string;
    balanceAfter: string;
  }>;
  fileName: string;
}

export type CustomerDocument = InvoiceDocument | ReceiptDocument;

/** Which document, by the record it describes. Never markup, never bytes. */
export type DocumentRef =
  { kind: "invoice"; id: string } | { kind: "receipt"; id: string };

export interface SendDocumentInput {
  document: DocumentRef;
  to: string;
  subject: string;
  message: string;
}

/**
 * Printing, saving and sending a customer document.
 *
 * The renderer names a document and never supplies its content: the main
 * process fetches the authoritative view model, renders the one template it
 * owns, and prints, saves or hands the bytes to the accounting service to
 * email. No filesystem, print or network primitive is exposed.
 */
export interface DocumentsApi {
  /** The authoritative view model, for showing what will be sent. */
  get(ref: DocumentRef): Promise<Result<CustomerDocument>>;
  /** Opens the system print dialog for this document alone. */
  print(ref: DocumentRef): Promise<Result<{ printed: boolean }>>;
  /** Asks where to save, then writes the PDF. */
  save(ref: DocumentRef): Promise<Result<{ saved: boolean; fileName: string }>>;
  /** Renders the same PDF and asks the accounting service to email it. */
  send(
    input: SendDocumentInput,
  ): Promise<Result<{ status: "sent"; to: string }>>;
}
