// Shape checks for books, ledger and report IPC arguments. They mirror the
// API's zod schemas closely enough that malformed renderer input never reaches
// the network; the API remains authoritative for every accounting rule.
// organizationId and request ids are never accepted from the renderer.
import type { Result } from "../shared/ipc.types";
import {
  JOURNAL_STATUSES,
  PAYMENT_METHODS,
  TRADE_STATUSES,
  type ExpenseInput,
  type JournalListQuery,
  type JournalVoucherInput,
  type PaymentInput,
  type PaymentKind,
  type PaymentMethod,
  type ReportRequest,
  type TradeDocumentInput,
  type TradeKind,
  type TradeListQuery,
} from "../shared/ledger.types";
import { INPUT_INVALID } from "./identity-input";

class Invalid extends Error {}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
/** numeric(20,4): up to 16 integer digits, up to 4 fraction digits, non-negative. */
const MONEY = /^(0|[1-9]\d{0,15})(\.\d{1,4})?$/;
const QUANTITY = /^(0|[1-9]\d{0,13})(\.\d{1,6})?$/;
const MAX_ROWS = 200;

const fail = (): never => {
  throw new Invalid();
};
const obj = (value: unknown): Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : fail();
const uuid = (value: unknown): string =>
  typeof value === "string" && UUID.test(value) ? value.toLowerCase() : fail();
const date = (value: unknown): string =>
  typeof value === "string" && DATE.test(value) ? value : fail();
const money = (value: unknown): string =>
  typeof value === "string" && MONEY.test(value) ? value : fail();
const text = (value: unknown, max: number): string =>
  typeof value === "string" &&
  value.trim().length >= 1 &&
  value.trim().length <= max
    ? value.trim()
    : fail();
const optionalText = (
  value: unknown,
  max: number,
): string | null | undefined => {
  if (value === undefined) return undefined;
  if (value === null || value === "") return null;
  return typeof value === "string" && value.trim().length <= max
    ? value.trim() || null
    : fail();
};
const optional = <T>(
  value: unknown,
  parse: (value: unknown) => T,
): T | undefined => (value === undefined ? undefined : parse(value));
const int =
  (min: number, max: number) =>
  (value: unknown): number =>
    Number.isInteger(value) &&
    (value as number) >= min &&
    (value as number) <= max
      ? (value as number)
      : fail();
const oneOf =
  <T extends string>(values: readonly T[]) =>
  (value: unknown): T =>
    values.includes(value as T) ? (value as T) : fail();
const list = <T>(
  value: unknown,
  parse: (value: unknown) => T,
  min = 1,
  max = MAX_ROWS,
): T[] =>
  Array.isArray(value) && value.length >= min && value.length <= max
    ? value.map(parse)
    : fail();
const kind = oneOf<TradeKind>(["invoice", "bill"]);

/** Drops undefined keys so the API's strict schemas see only supplied fields. */
function compact<T extends Record<string, unknown>>(value: T): T {
  return Object.fromEntries(
    Object.entries(value).filter(([, v]) => v !== undefined),
  ) as T;
}

function guard<T>(parse: () => T): Result<T> {
  try {
    return { ok: true, data: parse() };
  } catch (error) {
    if (error instanceof Invalid) return { ok: false, error: INPUT_INVALID };
    throw error;
  }
}

export const parseLedgerId = (value: unknown): Result<string> =>
  guard(() => uuid(value));

export const parseIdList = (value: unknown): Result<string[]> =>
  guard(() => {
    const ids = list(value, uuid);
    if (new Set(ids).size !== ids.length) fail();
    return ids;
  });

export const parseJournalListQuery = (
  value: unknown,
): Result<JournalListQuery> =>
  guard(() => {
    const v = obj(value);
    return compact({
      branchId: optional(v.branchId, uuid),
      status: optional(v.status, oneOf(JOURNAL_STATUSES)),
      sourceType: optional(v.sourceType, (s) => text(s, 50)),
      fromDate: optional(v.fromDate, date),
      toDate: optional(v.toDate, date),
      search: optional(v.search, (s) => text(s, 200)),
      limit: optional(v.limit, int(1, 200)),
      offset: optional(v.offset, int(0, 1_000_000)),
    });
  });

export const parseVoucherBatch = (
  value: unknown,
): Result<JournalVoucherInput[]> =>
  guard(() =>
    list(value, (row) => {
      const v = obj(row);
      return compact({
        branchId: optional(v.branchId, uuid),
        transactionDate: date(v.transactionDate),
        postingDate: date(v.postingDate),
        description: text(v.description, 2000),
        reference: optionalText(v.reference, 200),
        lines: list(
          v.lines,
          (line) => {
            const l = obj(line);
            const debit = money(l.debit);
            const credit = money(l.credit);
            return compact({
              accountId: uuid(l.accountId),
              debit,
              credit,
              description: optionalText(l.description, 2000),
            });
          },
          2,
          500,
        ),
      });
    }),
  );

export const parseJournalReverse = (
  value: unknown,
): Result<{ id: string; postingDate: string; reason: string }> =>
  guard(() => {
    const v = obj(value);
    return {
      id: uuid(v.id),
      postingDate: date(v.postingDate),
      reason: text(v.reason, 2000),
    };
  });

export const parseTradeList = (
  value: unknown,
): Result<{ kind: TradeKind; query: TradeListQuery }> =>
  guard(() => {
    const v = obj(value);
    const q = obj(v.query);
    return {
      kind: kind(v.kind),
      query: compact({
        branchId: optional(q.branchId, uuid),
        status: optional(q.status, oneOf(TRADE_STATUSES)),
        partyId: optional(q.partyId, uuid),
        search: optional(q.search, (s) => text(s, 200)),
        fromDate: optional(q.fromDate, date),
        toDate: optional(q.toDate, date),
        limit: optional(q.limit, int(1, 200)),
        offset: optional(q.offset, int(0, 1_000_000)),
      }),
    };
  });

export const parseTradeRef = (
  value: unknown,
): Result<{ kind: TradeKind; id: string }> =>
  guard(() => {
    const v = obj(value);
    return { kind: kind(v.kind), id: uuid(v.id) };
  });

export const parseTradeIds = (
  value: unknown,
): Result<{ kind: TradeKind; ids: string[] }> =>
  guard(() => {
    const v = obj(value);
    const ids = parseIdList(v.ids);
    return ids.ok ? { kind: kind(v.kind), ids: ids.data } : fail();
  });

export const parseTradeBatch = (
  value: unknown,
): Result<{ kind: TradeKind; documents: TradeDocumentInput[] }> =>
  guard(() => {
    const v = obj(value);
    return {
      kind: kind(v.kind),
      documents: list(v.documents, (row) => {
        const d = obj(row);
        const documentDate = date(d.documentDate);
        const dueDate = date(d.dueDate);
        if (dueDate < documentDate) fail();
        return compact({
          branchId: optional(d.branchId, uuid),
          partyId: uuid(d.partyId),
          documentDate,
          dueDate,
          reference: optionalText(d.reference, 200),
          notes: optionalText(d.notes, 2000),
          lines: list(
            d.lines,
            (line) => {
              const l = obj(line);
              return compact({
                description: text(l.description, 2000),
                quantity:
                  typeof l.quantity === "string" &&
                  QUANTITY.test(l.quantity) &&
                  /[1-9]/.test(l.quantity)
                    ? l.quantity
                    : fail(),
                unitPrice: money(l.unitPrice),
                productServiceId:
                  l.productServiceId === undefined
                    ? undefined
                    : uuid(l.productServiceId),
                // Absent for a sales invoice; the service resolves it.
                accountId:
                  l.accountId === undefined ? undefined : uuid(l.accountId),
                discountPercent:
                  l.discountPercent === undefined || l.discountPercent === ""
                    ? undefined
                    : typeof l.discountPercent === "string" &&
                        /^\d{1,3}(\.\d{1,4})?$/.test(l.discountPercent)
                      ? l.discountPercent
                      : fail(),
                discountAmount:
                  l.discountAmount === undefined || l.discountAmount === ""
                    ? undefined
                    : money(l.discountAmount),
                taxOptionId:
                  l.taxOptionId === null || l.taxOptionId === undefined
                    ? undefined
                    : uuid(l.taxOptionId),
              });
            },
            1,
            50,
          ),
        });
      }),
    };
  });

export const parseOpenDocuments = (
  value: unknown,
): Result<{ kind: TradeKind; partyId: string; branchId?: string }> =>
  guard(() => {
    const v = obj(value);
    return compact({
      kind: kind(v.kind),
      partyId: uuid(v.partyId),
      branchId: optional(v.branchId, uuid),
    });
  });

export const parseTaxOptionsQuery = (
  value: unknown,
): Result<{ kind: TradeKind; onDate: string }> =>
  guard(() => {
    const v = obj(value);
    return { kind: kind(v.kind), onDate: date(v.onDate) };
  });

export const parsePaymentList = (
  value: unknown,
): Result<{
  paymentType?: PaymentKind;
  branchId?: string;
  partyId?: string;
  fromDate?: string;
  toDate?: string;
  limit?: number;
  offset?: number;
}> =>
  guard(() => {
    const v = obj(value);
    return compact({
      paymentType: optional(
        v.paymentType,
        oneOf<PaymentKind>(["customer_receipt", "supplier_payment"]),
      ),
      branchId: optional(v.branchId, uuid),
      partyId: optional(v.partyId, uuid),
      fromDate: optional(v.fromDate, date),
      toDate: optional(v.toDate, date),
      limit: optional(v.limit, int(1, 200)),
      offset: optional(v.offset, int(0, 1_000_000)),
    });
  });

export const parsePaymentInput = (value: unknown): Result<PaymentInput> =>
  guard(() => {
    const v = obj(value);
    const allocations = list(v.allocations, (row) => {
      const a = obj(row);
      return { documentId: uuid(a.documentId), amount: money(a.amount) };
    });
    if (
      new Set(allocations.map((a) => a.documentId)).size !== allocations.length
    )
      fail();
    return compact({
      kind: oneOf<PaymentKind>(["customer_receipt", "supplier_payment"])(
        v.kind,
      ),
      branchId: optional(v.branchId, uuid),
      partyId: uuid(v.partyId),
      paymentDate: date(v.paymentDate),
      bankAccountId: uuid(v.bankAccountId),
      reference: optionalText(v.reference, 200),
      paymentMethod: optional(
        v.paymentMethod,
        oneOf<PaymentMethod>(PAYMENT_METHODS),
      ),
      allocations,
    });
  });

export const parseExpenseList = (
  value: unknown,
): Result<{
  branchId?: string;
  fromDate?: string;
  toDate?: string;
  search?: string;
  limit?: number;
  offset?: number;
}> =>
  guard(() => {
    const v = obj(value);
    return compact({
      branchId: optional(v.branchId, uuid),
      fromDate: optional(v.fromDate, date),
      toDate: optional(v.toDate, date),
      search: optional(v.search, (s) => text(s, 200)),
      limit: optional(v.limit, int(1, 200)),
      offset: optional(v.offset, int(0, 1_000_000)),
    });
  });

export const parseExpenseInput = (value: unknown): Result<ExpenseInput> =>
  guard(() => {
    const v = obj(value);
    return compact({
      expenseDate: date(v.expenseDate),
      branchId: optional(v.branchId, uuid),
      supplierId:
        v.supplierId === null ||
        v.supplierId === undefined ||
        v.supplierId === ""
          ? null
          : uuid(v.supplierId),
      expenseAccountId: uuid(v.expenseAccountId),
      bankAccountId: uuid(v.bankAccountId),
      amount: money(v.amount),
      description: text(v.description, 2000),
      reference: optionalText(v.reference, 200),
      paymentMethod: optional(
        v.paymentMethod,
        oneOf<PaymentMethod>(PAYMENT_METHODS),
      ),
    });
  });

export const parseReportRequest = (value: unknown): Result<ReportRequest> =>
  guard((): ReportRequest => {
    const v = obj(value);
    const branchId = optional(v.branchId, uuid);
    const range = () => {
      const fromDate = date(v.fromDate);
      const toDate = date(v.toDate);
      if (toDate < fromDate) fail();
      return { fromDate, toDate };
    };
    switch (v.report) {
      case "trial-balance":
        return compact({
          report: "trial-balance" as const,
          branchId,
          asOfDate: date(v.asOfDate),
          includeZeroBalances: optional(v.includeZeroBalances, (b) =>
            typeof b === "boolean" ? b : fail(),
          ),
        });
      case "balance-sheet":
      case "tax-liabilities":
      case "receivables-ageing":
      case "payables-ageing":
        return compact({
          report: v.report,
          branchId,
          asOfDate: date(v.asOfDate),
        }) as ReportRequest;
      case "profit-loss":
        return compact({ report: "profit-loss", branchId, ...range() });
      case "general-ledger":
        return compact({
          report: "general-ledger" as const,
          branchId,
          ...range(),
          accountId: optional(v.accountId, uuid),
          limit: optional(v.limit, int(1, 500)),
          offset: optional(v.offset, int(0, 100_000)),
        });
      case "customer-statement":
      case "supplier-statement":
        return compact({
          report: v.report,
          branchId,
          partyId: uuid(v.partyId),
          ...range(),
        }) as ReportRequest;
      default:
        return fail();
    }
  });
