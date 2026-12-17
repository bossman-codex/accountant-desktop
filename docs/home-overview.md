# Home: financial overview and working hub

Home keeps the accounting position prominent and adds direct access to common
work. It uses restrained table-like surfaces, compact controls and the existing
deep-green accent rather than large dashboard tiles.

## Authoritative figures

| Metric                             | Existing source                                                             | Permission                            |
| ---------------------------------- | --------------------------------------------------------------------------- | ------------------------------------- |
| Revenue, Expenses, Net profit/loss | Profit & Loss report for the working period                                 | `reports.view`                        |
| Cash & bank                        | Trial Balance at period end, matched to active bank-account ledger mappings | `reports.view` + `bank_accounts.view` |
| Receivables                        | Receivables ageing supported outstanding and overdue buckets                | `reports.view`                        |
| Payables                           | Payables ageing supported outstanding and overdue buckets                   | `reports.view`                        |

Loading reserves space without a number. Failed reports display Unavailable and
a retry action. Missing report permission shows an explanation and no financial
figures.

## Quick actions

Permission-aware links open the existing create forms through additive deep
links: Create Invoice, Record Expense, Receive Payment, Create Bill, Add
Customer and Add Product / Service. Home contains no duplicate forms.

## Recent activity

The compact list uses the existing posted-journal read model. It shows
reference, description, source type, amount and date. Rows open the journal
record only because that source id is resolvable; journal remains absent from
normal primary navigation.

## Useful shortcuts

Permission-filtered links open Invoices, Customers, Products & Services,
Expenses, Profit & Loss, Balance Sheet and Chart of Accounts. They use a compact
responsive grid. **All shortcuts** opens `#/shortcuts`, a grouped directory built
from the same centralized navigation registry and API permissions as the rest
of the shell.

## Verification

`npm run shots:home` captures Home at 1366×768, 1440×900 and 1920×1080 and
checks overflow and renderer console errors.
