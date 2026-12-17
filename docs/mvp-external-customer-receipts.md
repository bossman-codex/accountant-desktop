# External / offline customer receipts (MVP)

What "Receive payment" means in this application, and what the implemented
workflow guarantees. Proved against real PostgreSQL through the API
(`accountant-api/api/tests/sales-acceptance.test.ts`) and through the approved
desktop in real Electron.

## What it means

**Receive payment records money the business has already received outside this
application** — a bank transfer straight into the company's account, cash, a
cheque. The application records the financial event after it happened. It does
not move money, and it contacts no payment processor: there is no Paystack,
Flutterwave, Stripe or bank-API call anywhere in this path, and the whole
workflow runs with nothing but the accounting service reachable.

The same model records supplier payments, in the other direction.

## Where it starts

- **From the invoice.** An invoice that is in the books and still owes
  something (`posted` or `partially_paid`, balance due greater than zero) offers
  **Receive payment**, for a role that holds `payments.create`. A draft invoice
  does not offer it — a draft is not in the books — and a settled invoice does
  not either, because unapplied customer credit is not part of this MVP. The
  action is hidden in those cases _and_ the service refuses the same thing
  server-side.
- **From Sales → Payments**, where a receipt is recorded without starting from
  a document.

Opened from an invoice, the form arrives with that customer fixed and that
invoice chosen, with its balance due offered as the amount applied — which the
user can change, because partial payment is the normal case. The service still
checks the customer, the document, the organization and what is outstanding.

## The fields

| Field              | Meaning                                                                | Status            |
| ------------------ | ---------------------------------------------------------------------- | ----------------- |
| Customer           | who paid                                                               | existed           |
| Payment date       | the business date the money was received                               | existed           |
| Amount applied     | what is applied to each document                                       | existed           |
| Paid into          | **where the money arrived** — a bank or cash account of this company   | existed           |
| Payment method     | **how the money changed hands**                                        | added (phase 2.1) |
| Reference          | the external reference: transfer reference, cheque number, teller slip | existed           |
| Applied to invoice | the allocation, one row per document                                   | existed           |

**Paid into and Payment method are different things.** Paid into is financially
significant: the backend resolves that bank account's own ledger account and
posts to it. Payment method is descriptive metadata recorded with the payment;
it never selects an account. This was proved by paying one bill from two
different accounts with two different methods — each ledger account moved on its
own.

## Supported methods

The accounting service defines exactly four, and the desktop shows their labels:

| Stored value    | Shown as      |
| --------------- | ------------- |
| `bank_transfer` | Bank transfer |
| `cash`          | Cash          |
| `cheque`        | Cheque        |
| `other`         | Other         |

The mapping lives in one place (`renderer/books/format.ts`). A value the service
does not define is refused by the main process and by the API; a payment
recorded before this field existed has no method and simply shows nothing.

## Cash

Cash is supported through the same destination abstraction: a cash-on-hand
account is a bank-account record whose ledger account is the company's cash
account, and it is selected in **Paid into** like any other. Choosing
`Method = Cash` does not by itself pick an account and does not create one. If a
company has no cash account configured, cash receipts have nowhere to go until
one is set up — how a company should model cash on hand is a setup decision, not
something this phase invented.

## Invariants

1. A receipt posts once: debit the selected bank account's ledger account,
   credit the receivable control account taken from **the invoice's own posted
   journal**, balanced, inside one transaction with the invoice row locked.
2. Revenue is not recognised again. A receipt's profit-and-loss delta is
   exactly 0.0000.
3. Outstanding is derived from posted allocations; over-allocation is refused
   and can never make a balance negative.
4. Allocations must cover the amount received: unapplied cash and overpayment
   are refused, because customer credit is not a feature here.
5. A receipt settles only that customer's posted invoices, in the same
   organization and currency.
6. The same submission twice is one receipt (`PAYMENT_ALREADY_RECORDED`), and
   two concurrent receipts for the same balance leave exactly one.
7. Method and reference persist through the API, PostgreSQL, the response, a
   navigation away, reopening the invoice and an Electron restart.
8. A refusal writes nothing: no payment, no allocation, no journal.
9. After recording, the desktop returns to the invoice (or to the payments
   register when it started there) and **re-reads it from the service**. It
   never computes the new outstanding locally, and never navigates to a journal.

## Customer payment vs bank statement transaction

A **customer payment** is the business stating it received money. A **bank
statement transaction** is the bank's own evidence that money entered the
account. They are separate concepts and stay separate: recording a receipt
creates a payment, its allocations and one ledger posting — no statement line is
fabricated. No bank feed, import or reconciliation exists in this MVP, and the
model can link the two later without duplicating the cash effect.

## Acceptance figures

A fictional 1,000.00 invoice, settled by two bank transfers the business had
already received:

| Step                                  | Paid       | Outstanding     | Receivable  | Bank        | Revenue     |
| ------------------------------------- | ---------- | --------------- | ----------- | ----------- | ----------- |
| Issued                                | 0.0000     | 1,000.0000      | +1,000.0000 | 0.0000      | +1,000.0000 |
| 400.00 received (`TEST-TRANSFER-400`) | 400.0000   | 600.0000        | −400.0000   | +400.0000   | +0.0000     |
| 600.00 received (`TEST-TRANSFER-600`) | 1,000.0000 | 0.0000          | −600.0000   | +600.0000   | +0.0000     |
| Net                                   | 1,000.0000 | 0.0000 (`paid`) | 0.0000      | +1,000.0000 | +1,000.0000 |

Trial balance balanced at every step; AR ageing 1,000 → 600 → 0, reconciled with
the control account throughout.
