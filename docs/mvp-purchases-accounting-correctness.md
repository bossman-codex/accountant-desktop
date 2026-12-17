# Purchases accounting correctness (MVP)

What the implemented Bill → Accounts Payable → Supplier payment workflow
actually guarantees, proved against real PostgreSQL through the API
(`accountant-api/api/tests/purchases-acceptance.test.ts`) and through the
approved desktop in real Electron.

The acceptance transaction is fictional: a 1,000.00 bill (Line A 600.00, Line B
400.00), a 300.00 payment and a 700.00 payment. 1,000.00 / 300.00 / 700.00 are
test values, not business or statutory figures.

## Account mappings the scenario actually used

Nothing below is hardcoded in application code; each came from the test
organization's own configuration.

| Role                   | Account used                   | Where it came from                                             |
| ---------------------- | ------------------------------ | -------------------------------------------------------------- |
| Payable control        | `2000 Trade payables`          | `organization_accounting_settings.accounts_payable_account_id` |
| Expense, Line A        | `6000 Rent expense`            | the account chosen on the bill line                            |
| Expense, Line B        | `6100 Office supplies expense` | the account chosen on the bill line                            |
| Paid from (first)      | `1010 Fictional bank`          | `bank_accounts.ledger_account_id` of the selected account      |
| Paid from (split test) | `1020 Fictional second bank`   | a second bank account, moved independently                     |

A payment does not look the payable account up again: it reads the control
account from the **bill's own posted journal**, so a later settings change
cannot relieve a different account than the one that was credited.

## Invariants

1. **A draft bill is not an accounting event.** It writes no journal
   (`journalId` null) and moves no report; trial balance, profit and loss,
   balance sheet and the general ledger are byte-identical before and after, and
   AP ageing stays at zero. Drafts round-trip (party, dates, supplier bill
   number, every line) and can be edited and reopened.
2. **Recording posts exactly once.** A second finalize is refused
   (`SOURCE_ALREADY_POSTED`, 409) and a posted bill is no longer an editable
   draft (`SOURCE_STATUS_INVALID`, 409). The ledger holds one entry number for
   the bill.
3. **The bill posting is balanced and per line.** One credit to the payable
   control account for the document total, one debit per bill line to that
   line's own expense account; total debit = total credit = total.
4. **The expense is recognised once, when the bill is recorded.** Payments move
   cash and payable only: profit and loss is unchanged by a payment (delta
   0.0000).
5. **Outstanding is derived from posted payments.** A payment locks the bill,
   recomputes the settled amount from posted allocations and refuses an
   allocation larger than what remains; the stored `amount_paid` and
   `balance_due` are written from that same computation inside the transaction,
   so they cannot drift from the allocations.
6. **Status follows the money**: `posted` → `partially_paid` → `paid`, decided
   by the recomputed remainder, never by the caller.
7. **Outstanding can never go negative**, including under two concurrent
   payments for the same remaining balance: the row is locked, one request is
   accepted and the other refused with
   `PAYMENT_EXCEEDS_OUTSTANDING_BALANCE`.
8. **Allocations must cover the payment.** Paying 500.00 while applying 300.00
   is refused (`PAYMENT_ALLOCATION_MISMATCH`): supplier prepayments and
   on-account credit are not features of this MVP and none was invented.
9. **A payment settles only its own supplier's posted bills**, in the same
   organization and currency, whose journal provenance matches.
10. **Every refusal is atomic**: no payment row, no allocation, no journal, and
    all three reports unchanged.
11. **Paid from is authoritative and organization-scoped.** The renderer sends a
    bank account id, never a ledger account; the backend resolves the ledger
    account from that bank account and refuses an id that is not this
    organization's.
12. **Payment method is metadata only.** `bank_transfer | cash | cheque |
other` is recorded for the business record and never selects an account —
    a cheque from one bank account and a transfer from another moved exactly
    their own ledger accounts.
13. **The same submission twice is one payment.** A repeated `requestId` is
    refused with `PAYMENT_ALREADY_RECORDED` and the bill's balance is unchanged.
14. **Money is exact.** 0.10, 0.20, 1000.01 and 999999.99 round-trip through
    bill, posting, payments and reports; the bill totalled 1001000.30 and
    settled to 0.0000.
15. **Organization isolation holds.** A foreign session cannot read the bill
    (404) or pay it (403), with or without this organization's id.
16. **Permissions are enforced server-side and change nothing when refused.** A
    bookkeeper may enter a bill but not record it (403, `PERMISSION_DENIED`);
    the draft stays a draft, the books are unchanged and the session stays
    valid. An auditor cannot pay.
17. **Postings are traceable**: `sourceType` + `sourceId` (`bill` → the bill,
    `payment` → the payment), and both appear in `audit_logs`.

## Supplier payment vs bank statement transaction

A **supplier payment** is the business stating it paid a supplier — money it
sent outside this application, by transfer, cash or cheque. A **bank statement
transaction** would be the bank's own evidence that money left the account.
They are separate concepts and the code keeps them separate: recording a
payment creates a payment, its allocations and one ledger posting, and nothing
resembling an imported statement line. No bank feed, import or reconciliation
exists in this MVP, and the model stays compatible with linking the two later
without duplicating the cash effect.

## The acceptance checkpoints

Deltas are measured against a baseline captured before the bill existed.

| Checkpoint      | Payable 2000 | Bank 1010   | Expense                 | Bill outstanding                 | Trial balance               |
| --------------- | ------------ | ----------- | ----------------------- | -------------------------------- | --------------------------- |
| A — draft saved | 0.0000       | 0.0000      | 0.0000                  | 1,000.0000 (business state only) | balanced, unchanged         |
| B — recorded    | +1,000.0000  | 0.0000      | +1,000.0000 (600 + 400) | 1,000.0000                       | balanced                    |
| C — 300.00 paid | −300.0000    | −300.0000   | +0.0000                 | 700.0000                         | balanced                    |
| D — 700.00 paid | −700.0000    | −700.0000   | +0.0000                 | 0.0000                           | balanced                    |
| D vs baseline   | 0.0000       | −1,000.0000 | +1,000.0000             | settled (`paid`)                 | balanced, difference 0.0000 |

AP ageing reported 1,000.0000 → 700.0000 → 0.0000 and stayed reconciled with
the control account (`difference: 0.0000`) at every checkpoint.

## The balance sheet and the accounting equation

Unchanged from the Sales phase: this engine does not close current earnings into
equity (`currentEarningsAddedToEquity: false`), so

```text
assets − liabilities − equity  =  unclosedRevenueExpenseBalance  =  −1,000.0000
```

after the bill. The tests assert that identity. How the balance sheet should
present current earnings remains **REQUIRES ACCOUNTANT CONFIRMATION**.

## What is not covered

Direct expenses paid without a bill, payroll, reconciliation, documents, period
close, purchase orders, supplier credits and refunds. Tax: the acceptance
scenario ran with no verified tax rule (`/tax-options` returned none and
`taxTotal` was 0.0000), which is what isolates core Purchases accounting from
tax configuration.
