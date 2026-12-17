// Books, ledgers and reports contract (Phase 5, ledger-first ERP). Field names
// mirror accountant-api's journals, trade-document, payment, expense, tax-option,
// batch and reports modules. Money is always exact decimal text; nothing here is
// a JavaScript number except counts, indexes and paging values. The renderer
// never supplies an organizationId or a request id: the main process adds both.
import type { ApiError, Result } from "./ipc.types";

export type DecimalString = string;
export type IsoDate = string;

export interface Paged<T> {
  items: T[];
  hasMore: boolean;
}

// ---- Batch results ----------------------------------------------------------
export interface BatchRowResult<T> {
  index: number;
  ok: boolean;
  data?: T;
  /** Carries the same safe business facts a single refusal does. */
  error?: { code: string; message: string; details?: ApiError["details"] };
}

export interface BatchResult<T> {
  results: BatchRowResult<T>[];
  succeeded: number;
  failed: number;
}

export interface PostedRef {
  id: string;
  journalId: string;
  entryNumber: string;
}

// ---- Journals ---------------------------------------------------------------
export const JOURNAL_STATUSES = [
  "draft",
  "approved",
  "posted",
  "voided",
  "reversed",
] as const;
export type JournalStatus = (typeof JOURNAL_STATUSES)[number];

export interface JournalSummary {
  id: string;
  entryNumber: string;
  transactionDate: IsoDate;
  postingDate: IsoDate | null;
  reference: string | null;
  description: string | null;
  sourceType: string;
  sourceId: string | null;
  status: JournalStatus;
  reversalOfId: string | null;
  totalDebit: DecimalString;
  totalCredit: DecimalString;
  branchId: string | null;
}

export interface JournalLine {
  id: string;
  description: string | null;
  debit: DecimalString;
  credit: DecimalString;
  accountId: string;
  accountCode: string;
  accountName: string;
}

export interface JournalDetail extends JournalSummary {
  lines: JournalLine[];
  reversedBy: { id: string; entryNumber: string } | null;
}

export interface JournalListQuery {
  branchId?: string;
  status?: JournalStatus;
  sourceType?: string;
  fromDate?: IsoDate;
  toDate?: IsoDate;
  search?: string;
  limit?: number;
  offset?: number;
}

/** One voucher typed into the journal register. */
export interface JournalVoucherInput {
  branchId?: string;
  transactionDate: IsoDate;
  postingDate: IsoDate;
  description: string;
  reference?: string | null;
  lines: Array<{
    accountId: string;
    debit: DecimalString;
    credit: DecimalString;
    description?: string | null;
  }>;
}

// ---- Invoices and bills -----------------------------------------------------
export type TradeKind = "invoice" | "bill";
export const TRADE_STATUSES = [
  "draft",
  "approved",
  "posted",
  "partially_paid",
  "paid",
  "voided",
] as const;
export type TradeStatus = (typeof TRADE_STATUSES)[number];

export interface TradeDocumentSummary {
  id: string;
  number: string;
  reference: string | null;
  partyId: string;
  partyName: string;
  documentDate: IsoDate;
  dueDate: IsoDate;
  status: TradeStatus;
  total: DecimalString;
  amountPaid: DecimalString;
  balanceDue: DecimalString;
  journalId: string | null;
  branchId: string;
  branchName: string;
  approvalStatus: string;
}

export interface TradeDocumentDetail extends TradeDocumentSummary {
  approvalRequired: boolean;
  currencyCode: string;
  subtotal: DecimalString;
  taxTotal: DecimalString;
  notes: string | null;
  lines: Array<{
    id: string;
    description: string;
    quantity: DecimalString;
    unitPrice: DecimalString;
    subtotal: DecimalString;
    taxAmount: DecimalString;
    total: DecimalString;
    accountId: string;
    accountCode: string;
    accountName: string;
    taxCodeLabel: string | null;
    /** Present on invoice lines created from the catalogue. */
    productServiceId?: string | null;
    /** Present on invoice lines; absent on a bill. */
    discountPercent?: DecimalString;
    discountAmount?: DecimalString;
  }>;
  allocations: Array<{
    paymentId: string;
    paymentDate: IsoDate;
    reference: string | null;
    paymentMethod: PaymentMethod | null;
    /** The receipt's own business number; null for a supplier payment. */
    receiptNumber: string | null;
    amount: DecimalString;
  }>;
}

export interface TradeListQuery {
  branchId?: string;
  status?: TradeStatus;
  partyId?: string;
  search?: string;
  fromDate?: IsoDate;
  toDate?: IsoDate;
  limit?: number;
  offset?: number;
}

/** One invoice or bill typed into the sales or purchases register. */
export interface TradeDocumentInput {
  branchId?: string;
  partyId: string;
  documentDate: IsoDate;
  dueDate: IsoDate;
  reference?: string | null;
  notes?: string | null;
  lines: Array<{
    description: string;
    quantity: DecimalString;
    unitPrice: DecimalString;
    /** Optional catalogue source for an invoice line; document snapshots remain authoritative. */
    productServiceId?: string;
    /**
     * A bill names the expense it is for. A sales invoice does not: normal users
     * sell things rather than choose ledger accounts, so the accounting service
     * resolves the company's configured sales revenue account.
     */
    accountId?: string;
    taxOptionId?: string | null;
    /** Per cent as a person says it: "10" is ten per cent. */
    discountPercent?: string;
    /** Money off this line before tax. */
    discountAmount?: DecimalString;
  }>;
}

export interface CreatedDocumentRef {
  id: string;
  number: string;
  total: DecimalString;
  status: string;
}

export interface OpenDocument {
  id: string;
  number: string;
  reference: string | null;
  documentDate: IsoDate;
  dueDate: IsoDate;
  total: DecimalString;
  amountPaid: DecimalString;
  balanceDue: DecimalString;
}

export interface TaxOption {
  id: string;
  name: string;
  jurisdiction: string;
  classification: string;
  taxCode: string;
  rate: DecimalString | null;
}

// ---- Payments and expenses --------------------------------------------------
export type PaymentKind = "customer_receipt" | "supplier_payment";

/** How the money changed hands outside this application. Metadata only: it
 * never decides the ledger account, which comes from the bank account. */
export const PAYMENT_METHODS = [
  "bank_transfer",
  "cash",
  "cheque",
  "other",
] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

export interface PaymentSummary {
  id: string;
  paymentType: PaymentKind;
  paymentDate: IsoDate;
  reference: string | null;
  paymentMethod: PaymentMethod | null;
  amount: DecimalString;
  status: string;
  journalId: string | null;
  partyName: string | null;
  partyId: string | null;
  bankAccountName: string | null;
  branchId: string;
  branchName: string;
  approvalStatus: string;
}

export interface PaymentInput {
  branchId?: string;
  kind: PaymentKind;
  partyId: string;
  paymentDate: IsoDate;
  bankAccountId: string;
  reference?: string | null;
  paymentMethod?: PaymentMethod | null;
  allocations: Array<{ documentId: string; amount: DecimalString }>;
}

export interface ExpenseSummary {
  id: string;
  expenseDate: IsoDate;
  reference: string | null;
  paymentMethod: PaymentMethod | null;
  description: string;
  total: DecimalString;
  journalId: string | null;
  payeeName: string | null;
  expenseAccountCode: string;
  expenseAccountName: string;
  bankAccountName: string | null;
  branchId: string;
  branchName: string;
  approvalStatus: string;
}

export interface ExpenseInput {
  branchId?: string;
  expenseDate: IsoDate;
  supplierId?: string | null;
  expenseAccountId: string;
  bankAccountId: string;
  amount: DecimalString;
  description: string;
  reference?: string | null;
  /** How the money left. Metadata: the bank account decides the accounting. */
  paymentMethod?: PaymentMethod | null;
}

export interface RecordedRef {
  id: string;
  journalId: string | null;
}

// ---- Reports ----------------------------------------------------------------
export type ReportRequest = (
  | {
      report: "trial-balance";
      asOfDate: IsoDate;
      includeZeroBalances?: boolean;
    }
  | { report: "balance-sheet"; asOfDate: IsoDate }
  | { report: "profit-loss"; fromDate: IsoDate; toDate: IsoDate }
  | {
      report: "general-ledger";
      fromDate: IsoDate;
      toDate: IsoDate;
      accountId?: string;
      limit?: number;
      offset?: number;
    }
  | { report: "receivables-ageing" | "payables-ageing"; asOfDate: IsoDate }
  | {
      report: "customer-statement" | "supplier-statement";
      partyId: string;
      fromDate: IsoDate;
      toDate: IsoDate;
    }
  | { report: "tax-liabilities"; asOfDate: IsoDate }
) & { branchId?: string };

export type ReportName = ReportRequest["report"];

export interface ReportEnvelope<T> {
  name: string;
  currencyCode: string;
  generatedAt: string;
  reviewReasons: string[];
  data: T;
}

export interface BalanceRow {
  id: string;
  code: string;
  name: string;
  accountType: "asset" | "liability" | "equity" | "revenue" | "expense";
  normalBalance: "debit" | "credit";
  parentAccountId: string | null;
  debits: DecimalString;
  credits: DecimalString;
  debitBalance: DecimalString;
  creditBalance: DecimalString;
  /** Balance expressed on the account's normal side (credit accounts positive when in credit). */
  normalBalanceAmount: DecimalString;
}

export interface TrialBalanceData {
  accounts: BalanceRow[];
  totals: {
    totalDebit: DecimalString;
    totalCredit: DecimalString;
    difference: DecimalString;
    isBalanced: boolean;
  };
}

export interface ProfitLossData {
  accounts: BalanceRow[];
  totals: {
    revenue: DecimalString;
    expense: DecimalString;
    netProfit: DecimalString;
  };
}

export interface BalanceSheetData {
  accounts: BalanceRow[];
  totals: {
    totalAssets: DecimalString;
    totalLiabilities: DecimalString;
    totalEquity: DecimalString;
    liabilitiesAndEquity: DecimalString;
    difference: DecimalString;
    isBalanced: boolean;
  };
  unclosedRevenueExpenseBalance: DecimalString;
}

export interface LedgerRow {
  id: string;
  journalId: string;
  accountId: string;
  accountCode: string;
  accountName: string;
  reportDate: IsoDate;
  entryNumber: string;
  reference: string | null;
  description: string | null;
  sourceType: string;
  sourceId: string | null;
  debit: DecimalString;
  credit: DecimalString;
  runningBalance: DecimalString;
}

export interface GeneralLedgerData {
  rows: LedgerRow[];
  summaries: Array<{
    accountId: string;
    openingBalance: DecimalString;
    closingBalance: DecimalString;
    debits: DecimalString;
    credits: DecimalString;
    totalRows: number;
  }>;
  totalRows: number;
}

export interface AgeingData {
  rows: Array<{
    id: string;
    partyId: string;
    partyName: string;
    number: string;
    documentDate: IsoDate;
    dueDate: IsoDate;
    originalAmount: DecimalString;
    amountPaid: DecimalString;
    outstandingAmount: DecimalString | null;
    daysOverdue: number;
    bucket: number;
    requiresReview: boolean;
  }>;
  byParty: Array<{
    partyId: string;
    partyName: string;
    supportedOutstanding: DecimalString;
    unresolvedCount: number;
  }>;
  byBucket: Array<{ bucket: number; amount: DecimalString }>;
  buckets: Array<{ index: number; label: string }>;
  supportedOutstanding: DecimalString;
  totalRows: number;
  reconciliation: {
    subledgerTotal: DecimalString;
    ledgerBalance: DecimalString;
    difference: DecimalString;
    isReconciled: boolean;
  };
}

export interface StatementData {
  rows: LedgerRow[];
  totals: {
    openingBalance: DecimalString;
    debits: DecimalString;
    credits: DecimalString;
    closingBalance: DecimalString;
  };
}

export interface TaxLiabilityData {
  reconciliation: Array<{
    accountId: string;
    subledgerTotal: DecimalString;
    ledgerBalance: DecimalString;
    difference: DecimalString;
    isReconciled: boolean;
  }>;
  limitations: string[];
}

// ---- Bridge namespace ---------------------------------------------------------
export interface LedgerApi {
  journals: {
    list(query: JournalListQuery): Promise<Result<Paged<JournalSummary>>>;
    get(id: string): Promise<Result<JournalDetail>>;
    createBatch(
      vouchers: JournalVoucherInput[],
    ): Promise<Result<BatchResult<{ id: string }>>>;
    postBatch(ids: string[]): Promise<Result<BatchResult<PostedRef>>>;
    voidDraft(id: string): Promise<Result<{ id: string; status: "voided" }>>;
    reverse(input: {
      id: string;
      postingDate: IsoDate;
      reason: string;
    }): Promise<Result<{ journalId: string }>>;
  };
  documents: {
    list(input: {
      kind: TradeKind;
      query: TradeListQuery;
    }): Promise<Result<Paged<TradeDocumentSummary>>>;
    get(input: {
      kind: TradeKind;
      id: string;
    }): Promise<Result<TradeDocumentDetail>>;
    createBatch(input: {
      kind: TradeKind;
      documents: TradeDocumentInput[];
    }): Promise<Result<BatchResult<CreatedDocumentRef>>>;
    postBatch(input: {
      kind: TradeKind;
      ids: string[];
    }): Promise<Result<BatchResult<PostedRef>>>;
    voidDraft(input: {
      kind: TradeKind;
      id: string;
    }): Promise<Result<{ id: string; status: "voided" }>>;
    open(input: {
      kind: TradeKind;
      partyId: string;
      branchId?: string;
    }): Promise<Result<OpenDocument[]>>;
    taxOptions(input: {
      kind: TradeKind;
      onDate: IsoDate;
    }): Promise<Result<TaxOption[]>>;
  };
  payments: {
    list(query: {
      paymentType?: PaymentKind;
      branchId?: string;
      partyId?: string;
      /** Inclusive calendar range on the payment date, filtered by the API. */
      fromDate?: IsoDate;
      toDate?: IsoDate;
      limit?: number;
      offset?: number;
    }): Promise<Result<Paged<PaymentSummary>>>;
    record(input: PaymentInput): Promise<Result<RecordedRef>>;
  };
  expenses: {
    list(query: {
      branchId?: string;
      fromDate?: IsoDate;
      toDate?: IsoDate;
      search?: string;
      limit?: number;
      offset?: number;
    }): Promise<Result<Paged<ExpenseSummary>>>;
    record(input: ExpenseInput): Promise<Result<RecordedRef>>;
  };
  report<T = unknown>(
    request: ReportRequest,
  ): Promise<Result<ReportEnvelope<T>>>;
}
