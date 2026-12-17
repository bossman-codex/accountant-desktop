# Sales accounting correctness (MVP)

What the implemented Sales workflow actually guarantees, proved against real
PostgreSQL through the API (`accountant-api/api/tests/sales-acceptance.test.ts`)
and through the approved desktop in real Electron.

The acceptance transaction is fictional: a 1,000.00 invoice (Line A 600.00,
Line B 400.00), a 400.00 receipt and a 600.00 receipt. 1,000.00 / 400.00 /
600.00 are test values, not business or statutory figures.

## Account mappings the scenario actually used

Nothing below is hardcoded in application code; each came from the test
organization's own configuration.

| Role               | Account used              | Where it came from                                                |
| ------------------ | ------------------------- | ----------------------------------------------------------------- |
| Receivable control | `1100 Trade receivables`  | `organization_accounting_settings.accounts_receivable_account_id` |
| Revenue, Line A    | `4000 Consulting revenue` | the account chosen on the invoice line                            |
| Revenue, Line B    | `4100 Hosting revenue`    | the account chosen on the invoice line                            |
| Bank               | `1010 Fictional bank`     | `bank_accounts.ledger_account_id` of the selected bank account    |

A receipt does not look the receivable account up again: it reads the control
account from the **invoice's own posted journal**, so a later settings change
cannot relieve a different account than the one that was charged.

## Invariants

1. **A draft is not an accounting event.** Saving a draft writes no journal
   (`journalId` is null) and moves no report: trial balance, profit and loss,
   balance sheet and the general ledger are byte-identical before and after, and
   AR ageing stays at zero.
2. **Issuing posts exactly once.** Posting is refused a second time
   (`SOURCE_ALREADY_POSTED`, 409), so a double click or a retry after an
   uncertain response cannot post the sale twice. The general ledger holds one
   entry number for the invoice.
3. **The invoice posting is balanced and per line.** One debit to the
   receivable control account for the document total, one credit per invoice
   line to that line's own revenue account; total debit = total credit = total.
4. **Revenue is recognised once, at issue.** Receipts move cash and receivable
   only: profit and loss is unchanged by a receipt (delta 0.0000).
5. **Outstanding is derived from posted payments.** A receipt locks the
   document, recomputes the settled amount from posted allocations, and refuses
   an allocation larger than what remains — the stored `amount_paid` and
   `balance_due` are written from that same computation inside the transaction,
   so they cannot drift from the allocations.
6. **Status follows the money.** `posted` → `partially_paid` → `paid` is
   decided by the recomputed remainder (`nextDue === 0` → `paid`), never by the
   caller.
7. **Outstanding can never go negative**, including under two concurrent
   receipts for the same remaining balance: the document row is locked, so one
   request is accepted and the other is refused with
   `PAYMENT_EXCEEDS_OUTSTANDING_BALANCE`.
8. **Allocations must cover the payment.** Unapplied cash and overpayments are
   refused (`INVALID_PAYMENT_ALLOCATION` /
   `PAYMENT_ALLOCATION_MISMATCH`) — customer credit is not a feature of this
   MVP and none was invented.
9. **A payment settles only its own party's posted documents**, in the same
   organization and currency, whose journal provenance matches; anything else is
   refused before any row is written.
10. **Every refusal is atomic.** After a refused receipt there is no payment
    row, no allocation row, no journal, and the reports are unchanged.
11. **Money is exact.** 0.10, 0.20, 1000.01 and 999999.99 round-trip through
    invoice, posting, receipts and reports as exact decimal text; the invoice
    totalled 1001000.30 and settled to 0.0000.
12. **Organization isolation holds.** A session from another organization cannot
    read this invoice (404) or pay it (403), with or without this
    organization's id in the request.
13. **Permissions are enforced server-side and change nothing when refused.** A
    bookkeeper may draft an invoice but not issue one (403,
    `PERMISSION_DENIED`); the draft stays a draft, the books are unchanged, and
    the session stays valid.
14. **Postings are traceable.** Each journal carries `sourceType` +
    `sourceId` (`invoice` → the invoice, `payment` → the payment), and the
    invoice, its posting and both receipts appear in `audit_logs`.

## The acceptance checkpoints

Deltas are measured against a baseline captured before the invoice existed, so
opening balances cannot disguise a wrong posting.

| Checkpoint          | Receivable 1100 | Bank 1010   | Revenue                 | Invoice outstanding              | Trial balance               |
| ------------------- | --------------- | ----------- | ----------------------- | -------------------------------- | --------------------------- |
| A — draft saved     | 0.0000          | 0.0000      | 0.0000                  | 1,000.0000 (business state only) | balanced, unchanged         |
| B — issued          | +1,000.0000     | 0.0000      | +1,000.0000 (600 + 400) | 1,000.0000                       | balanced                    |
| C — 400.00 received | −400.0000       | +400.0000   | +0.0000                 | 600.0000                         | balanced                    |
| D — 600.00 received | −600.0000       | +600.0000   | +0.0000                 | 0.0000                           | balanced                    |
| D vs baseline       | 0.0000          | +1,000.0000 | +1,000.0000             | settled (`paid`)                 | balanced, difference 0.0000 |

AR ageing reported 1,000.0000 → 600.0000 → 0.0000 and stayed reconciled with
the control account (`difference: 0.0000`) at every checkpoint.

## The balance sheet and the accounting equation

This reporting engine **does not close current earnings into equity**
(`currentEarningsAddedToEquity: false`, with
`REPORT_CURRENT_EARNINGS_REQUIRES_ACCOUNTANT_CONFIRMATION` in the report's
review reasons). So after the sale:

```text
assets − liabilities − equity  =  unclosedRevenueExpenseBalance  =  1,000.0000
```

`totals.isBalanced` is therefore false while a period's earnings are open, by
design. The invariant the tests assert is the one the engine actually defines:
`difference === unclosedRevenueExpenseBalance`. Whether the balance sheet should
present current earnings inside equity is an accounting-policy decision —
**REQUIRES ACCOUNTANT CONFIRMATION** — and was not decided here.

## What is not covered

Purchases, expenses, payroll, reconciliation, documents, period close, credit
notes and refunds. Tax: the acceptance scenario ran with no verified tax rule in
the organization (`/tax-options` returned none and `taxTotal` was 0.0000), which
is what isolates core Sales accounting from tax configuration.
