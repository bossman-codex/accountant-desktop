# Direct expense accounting correctness (MVP)

What the implemented direct-expense workflow actually guarantees, proved
against real PostgreSQL through the API
(`accountant-api/api/tests/expense-acceptance.test.ts`) and through the approved
desktop in real Electron.

The acceptance transaction is fictional: a 50,000.00 internet bill already paid
from the company's own bank account. 50,000.00 is a test value, not a business
or statutory figure.

## Bill or direct expense

|                 | Bill                                                                           | Direct expense                         |
| --------------- | ------------------------------------------------------------------------------ | -------------------------------------- |
| What happened   | a supplier charged the business                                                | the business already paid              |
| Accounting      | Dr expense / **Cr payable** when recorded, then Dr payable / Cr bank when paid | **Dr expense / Cr bank, in one event** |
| Leaves behind   | an amount owed, settled later                                                  | nothing owed                           |
| Records created | bill, then payment + allocation                                                | one expense record                     |
| Status          | `posted` → `partially_paid` → `paid`                                           | `paid` on creation                     |

A direct expense never enters the bill/AP lifecycle: no bill, no payable, no
allocation and no supplier payment are created, even when a payee is named.

## Account mappings the scenario actually used

| Role            | Account used                     | Where it came from                                             |
| --------------- | -------------------------------- | -------------------------------------------------------------- |
| Expense         | `6100 Internet and connectivity` | the account chosen on the expense                              |
| Paid from       | `1010 Fictional bank`            | `bank_accounts.ledger_account_id` of the selected account      |
| Cash variant    | `1050 Cash on hand`              | a bank-account record whose ledger account is the cash account |
| Payable control | `2000 Trade payables`            | configured, and deliberately **untouched**                     |

Nothing is hardcoded in application code.

## Invariants

1. **One event, one posting.** Recording an expense writes the expense row and
   one balanced journal (Dr the chosen expense account, Cr the chosen bank
   account's ledger account) in a single transaction, with the audit entry. A
   failure rolls all of it back; there is no state where the expense exists
   without its posting.
2. **No payable.** The payable control account's delta is exactly 0.0000, no
   bill is created, payables ageing stays empty, and no supplier payment is
   required.
3. **Recognised once.** The expense hits profit and loss when it is recorded.
   There is no later cash event to double count, because the money left in the
   same posting.
4. **Paid from is authoritative.** The renderer sends a bank-account id, never
   a ledger account; the service checks the account exists, is active, belongs
   to this organization and uses the organization currency, then posts to that
   account's own ledger account. Two expenses from two accounts moved
   `1010` by −30,000.00 and `1020` by −20,000.00, independently.
5. **Payment method is metadata.** `bank_transfer | cash | cheque | other`,
   the same vocabulary payments use, recorded on the expense and never used to
   choose an account — a cheque expense still left the account it named.
6. **The same submission twice is one expense.** A repeated `requestId` is
   refused with `EXPENSE_ALREADY_RECORDED`; the bank fell once and the expense
   rose once.
7. **Refusals are atomic.** Zero, negative, a forged expense account, a forged
   or foreign bank account and a date outside every accounting period are all
   refused with readable sentences, and leave no expense row, no journal and
   unchanged reports.
8. **Dates are calendar dates.** The date entered is the date stored and
   reported; `expense_date` is a `DATE` selected as text, never a timestamp
   converted through a zone.
9. **Money is exact.** 0.10, 0.20, 1000.01, 50000.99 and 999999.99 summed to
   exactly 1,051,001.29 across expense and bank, with the trial balance
   balanced.
10. **Organization isolation holds.** A foreign session cannot spend from this
    organization's bank account or post to its accounts, with or without this
    organization's id.
11. **Permissions are enforced server-side.** A role without `expenses.create`
    is refused (403, `PERMISSION_DENIED`), nothing is written, and the session
    stays valid.
12. **Postings are traceable**: `sourceType: expense`, `sourceId` the expense,
    and an `expense_posted` entry in `audit_logs`.
13. **No journal screen.** Recording an expense returns to the Expenses
    register, which is re-read from the service.

## Checkpoints

| Checkpoint             | Expense 6100                                                                                             | Bank 1010        | Payable 2000 | Trial balance               |
| ---------------------- | -------------------------------------------------------------------------------------------------------- | ---------------- | ------------ | --------------------------- |
| A — baseline           | —                                                                                                        | —                | —            | balanced                    |
| B — 50,000.00 recorded | **+50,000.0000**                                                                                         | **−50,000.0000** | **0.0000**   | balanced                    |
| C — reports            | P&L expense +50,000.0000, net profit −50,000.0000; balance sheet assets −50,000.0000, liabilities 0.0000 |                  |              | balanced, difference 0.0000 |
| D — reload and restart | persisted, with method, paid-from and reference                                                          |                  |              |                             |

The general ledger holds exactly two rows for the expense, under one entry
number, both carrying the expense as their source.

## Expense vs bank statement transaction

A direct expense is the business stating it spent money. A bank statement
transaction would be the bank's evidence that money left. They stay separate:
recording an expense creates an expense and one ledger posting, and nothing
resembling an imported statement line. No reconciliation exists; the model can
link them later without double counting the cash.

## Open questions (not decided here)

- **Which accounts may be chosen as the expense account.** The service checks
  that the account exists, is active and belongs to the organization, but does
  not require it to be an expense-type account: posting a direct expense to, for
  example, a receivable account is accepted today and produces a balanced entry.
  Whether the product should restrict the choice — and how — is
  **REQUIRES ACCOUNTANT CONFIRMATION** / **REQUIRES PROJECT OWNER CONFIRMATION**.
  No stricter rule was invented.
- **Tax on direct expenses.** The tax engine offers options for invoices and
  bills only; `documentType=expense` is refused, and the expense service posts a
  zero tax total with no tax code. Any taxed expense treatment is
  **REQUIRES VERIFIED TAX SPECIFICATION**.
- **Correcting a recorded expense.** An expense posts immediately and the
  desktop offers no edit or reversal for it. How a mistaken expense should be
  corrected is **REQUIRES PROJECT OWNER CONFIRMATION**; no reversal UI was
  invented.
- **Balance-sheet presentation of current-period earnings** remains
  **REQUIRES ACCOUNTANT CONFIRMATION**, unchanged from earlier phases.
