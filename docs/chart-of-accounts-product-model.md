# Chart of Accounts product model

The Chart of Accounts is an accounting workspace, not a setup register. It opens on Assets and presents five accounting classes as the primary navigation: Assets, Liabilities, Equity, Revenue and Expenses. Only the selected class is visible at one time. Search is limited to the selected class and matches the account name, visible type and description.

The normal table contains Account and Balance, grouped by type (see Grouping below). Account codes remain part of the API and database contract for compatibility, imports and audit work, but the desktop does not ask a person to assign them or show them in the normal Chart of Accounts workflow. The API generates a unique internal code when one is omitted. The API also derives the conventional normal balance from the accounting class.

## Account classes and types

The database and financial reports use the five existing account classes. The optional account subtype supplies the user-facing type within a class:

- Assets: Cash, Bank, Accounts receivable, Inventory, Other current asset, Fixed asset
- Liabilities: Accounts payable, Tax payable, Other current liability, Long-term liability
- Equity: Capital, Retained earnings, Current earnings, Other equity
- Revenue: Sales revenue, Service revenue, Other income
- Expenses: Cost of sales, Direct cost, Operating expense, Other expense

Subtypes refine presentation. Profit and loss, balance sheet and trial balance classification continues to use the authoritative account class.

A newly bootstrapped company receives six active starter accounts: Cash at bank, Trade receivables, Trade payables, Owner capital, Sales revenue and General expenses. The bootstrap also assigns receivables, payables and default sales revenue immediately, so the starter chart is operational rather than sample content.

## Grouping

Within a class, accounts are listed under a heading for each type, in the order the types are listed above, which is the order the statements read. Each heading shows the type, how many accounts are listed under it and the subtotal of those rows, added exactly from the same natural-side balances the rows show (so a contra account such as accumulated depreciation reduces its group). Accounts are in name order within their group.

Assets and Liabilities add Current and Non-current headings over their types: Fixed asset and Long-term liability are non-current, every other type is current. This follows the type names only; it is presentation and changes nothing in any report. An account whose type is missing or no longer offered is listed under "No type set".

While browsing the active chart every type keeps its heading, even with no accounts, and a person who can manage accounts gets an Add action on each heading that opens New account with the class and type already chosen. A search, or the Inactive or All statuses, shows only the groups with matching accounts and no Add actions.

## Class totals

Each class table ends with a compact, non-interactive total row. Assets, Liabilities and Equity use the existing Balance Sheet totals at the working-period end date. Revenue and Expenses use the existing Profit and Loss totals for the full working-period date range. Account rows use the same natural-side presentation as those reports, including parentheses for balances opposite the class's natural side.

The footer always represents the complete class. Search, Active/Inactive filtering and any visible-row limit do not recalculate or relabel it. Inactive accounts remain part of the authoritative report total when their posted history carries a balance.

## Detail and ledger activity

Selecting a row opens the account detail. The page shows the account name, visible type, class, current balance and any protected workflow purpose. Its Transactions table is the authoritative general-ledger report filtered by that exact account and the active working period. Each reference opens the journal that owns the ledger line.

## Custom and protected accounts

Custom accounts may be renamed, retyped within their original class, described, assigned a same-class parent, deactivated and reactivated. Deactivation preserves journals, report history and the account detail.

The API marks an account protected when any of these conditions applies:

- it is a system account;
- it is the receivable, payable, default sales revenue or payroll payable account;
- a bank account or tax code uses it;
- it has an active child account.

Protected accounts cannot be edited or deactivated. This is enforced by the API; hiding desktop actions is only a usability aid.

## Posting accounts

Accounts receivable, accounts payable and default sales revenue remain ordinary visible accounts in their respective classes. The Posting accounts dialog assigns an active asset, liability and revenue account respectively. Once assigned, the API protects them and posting services continue to resolve them by stored identifiers.

## Organization and permission boundaries

Every account operation is scoped by the active organization in the main process. The renderer cannot provide an organization identifier or make generic HTTP requests. Viewing requires `accounts.view`; creation, editing, deactivation and posting-account assignment require `accounts.manage`. Organization switches remount the scoped workspace and discard its query state.
