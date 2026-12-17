# Cross-module financial reconciliation (MVP)

One fictional company, all three money flows, one set of books. Proved against
real PostgreSQL through the API
(`accountant-api/api/tests/cross-module-reconciliation.test.ts`) and through the
approved desktop in real Electron.

All names and amounts are fictional test data, not business or statutory
figures.

## Acceptance company and baseline

**Fictional MVP Reconciliation Test Ltd**, created empty: a chart of accounts,
one accounting period (2026-01-01 → 2026-12-31), one bank account, one customer
and one supplier, and **no business transactions**. The baseline snapshot of
the trial balance, profit and loss and balance sheet was captured before the
first event; every figure below is a delta from it.

### Account mappings actually used

| Role               | Account                          | Where it came from                     |
| ------------------ | -------------------------------- | -------------------------------------- |
| Receivable control | `1100 Trade receivables`         | accounting settings                    |
| Payable control    | `2000 Trade payables`            | accounting settings                    |
| Bank               | `1010 Fictional bank`            | the bank account's `ledger_account_id` |
| Revenue            | `4000 Consulting revenue`        | chosen on the invoice line             |
| Bill expense       | `6000 Rent expense`              | chosen on the bill line                |
| Direct expense     | `6100 Internet and connectivity` | chosen on the expense                  |

## The reconciliation ledger

Deltas from baseline, taken from the reporting engine after each event. These
are the actual values printed by the acceptance test.

| Event                      | Bank      | Receivable | Payable  | Revenue   | Expenses | Profit    |
| -------------------------- | --------- | ---------- | -------- | --------- | -------- | --------- |
| 1. Invoice 1,000.00        | 0.0000    | 1000.0000  | 0.0000   | 1000.0000 | 0.0000   | 1000.0000 |
| 2. Receipt 400.00          | 400.0000  | 600.0000   | 0.0000   | 1000.0000 | 0.0000   | 1000.0000 |
| 3. Receipt 600.00          | 1000.0000 | 0.0000     | 0.0000   | 1000.0000 | 0.0000   | 1000.0000 |
| 4. Bill 600.00             | 1000.0000 | 0.0000     | 600.0000 | 1000.0000 | 600.0000 | 400.0000  |
| 5. Supplier payment 200.00 | 800.0000  | 0.0000     | 400.0000 | 1000.0000 | 600.0000 | 400.0000  |
| 6. Supplier payment 400.00 | 400.0000  | 0.0000     | 0.0000   | 1000.0000 | 600.0000 | 400.0000  |
| 7. Direct expense 100.00   | 300.0000  | 0.0000     | 0.0000   | 1000.0000 | 700.0000 | 300.0000  |

## Final reconciliation

| Metric            | Baseline | Expected delta | Actual delta | Result     |
| ----------------- | -------- | -------------- | ------------ | ---------- |
| Bank `1010`       | 0.0000   | +300.0000      | +300.0000    | reconciled |
| Receivable `1100` | 0.0000   | 0.0000         | 0.0000       | reconciled |
| Payable `2000`    | 0.0000   | 0.0000         | 0.0000       | reconciled |
| Revenue           | 0.0000   | +1,000.0000    | +1,000.0000  | reconciled |
| Expenses          | 0.0000   | +700.0000      | +700.0000    | reconciled |
| Profit            | 0.0000   | +300.0000      | +300.0000    | reconciled |

Profit and loss by account: `4000` +1,000.0000, `6000` +600.0000, `6100`
+100.0000. Balance sheet: total assets +300.0000, total liabilities 0.0000.
Receivables and payables ageing both reported 0.0000 outstanding, reconciled
with their control accounts.

## Posting events

Seven accounting events, each balanced, each once, each traceable to its
business record.

| Business event          | Source    | Debit     | Credit    | Balanced | Once | Traceable |
| ----------------------- | --------- | --------- | --------- | -------- | ---- | --------- |
| Invoice 1,000.00        | `invoice` | 1000.0000 | 1000.0000 | yes      | yes  | yes       |
| Customer receipt 400.00 | `payment` | 400.0000  | 400.0000  | yes      | yes  | yes       |
| Customer receipt 600.00 | `payment` | 600.0000  | 600.0000  | yes      | yes  | yes       |
| Bill 600.00             | `bill`    | 600.0000  | 600.0000  | yes      | yes  | yes       |
| Supplier payment 200.00 | `payment` | 200.0000  | 200.0000  | yes      | yes  | yes       |
| Supplier payment 400.00 | `payment` | 400.0000  | 400.0000  | yes      | yes  | yes       |
| Direct expense 100.00   | `expense` | 100.0000  | 100.0000  | yes      | yes  | yes       |

The general ledger holds exactly seven entry numbers and seven distinct source
ids. Bank debits are 400.0000 and 600.0000; bank credits are 200.0000,
400.0000 and 100.0000 — every cash movement once, in the right direction.

## No cross-module contamination

- Revenue is recognised by the invoice only; neither receipt added any.
- Expense is recognised by the bill and by the direct expense only; supplier
  payments added none.
- The direct expense created no payable, no bill and no allocation.
- Supplier payments and the expense left the receivable untouched; receipts
  left the payable untouched.
- No cash movement is counted twice: there is one ledger line per event and no
  statement-like record is fabricated.

## Balance sheet: two separate statements

- **Underlying ledger balances: reconciled.** Bank +300.0000, receivable
  0.0000, payable 0.0000, total assets +300.0000, total liabilities 0.0000.
- **Presentation: the known limitation remains.** The engine does not close
  current earnings into equity (`currentEarningsAddedToEquity: false`), so
  `assets − liabilities − equity = unclosedRevenueExpenseBalance = 300.0000` —
  exactly the period's profit, and nothing else. There is no unexplained
  discrepancy. How current earnings should be presented is
  **REQUIRES ACCOUNTANT CONFIRMATION** and was not guessed here.

## Exact decimals across the three modules

A second scenario in the same company, with non-round numbers: invoice
1,000.0100 settled by 400.0100 + 600.0000; bill 250.2000 settled by 250.2000;
direct expense 49.7900.

| Metric               | Expected    | Actual      |
| -------------------- | ----------- | ----------- |
| Revenue              | +1,000.0100 | +1,000.0100 |
| Expenses             | +299.9900   | +299.9900   |
| Profit               | +700.0200   | +700.0200   |
| Bank                 | +700.0200   | +700.0200   |
| Receivable / payable | 0.0000      | 0.0000      |

Trial balance difference 0.0000. No rounding tolerance is used anywhere; money
is compared as exact decimal text.

## Organization isolation

A second fictional company in the same database issued a 77,777.00 invoice of
its own. This company's trial balance, profit and loss, balance sheet, general
ledger and receivables ageing contain none of it, and this company's session
cannot report on the other one (403).

## Durability

The same trial balance, to the digit, is returned by a second API server
created against the same database — the books live in PostgreSQL, not in a
process. In Electron, every figure survived a full restart.
