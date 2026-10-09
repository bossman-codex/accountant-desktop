# MVP launch blockers

Only items that stop the **claimed** MVP from being used safely. Wishlist items
and intentionally post-MVP capabilities are not here.

Evidence comes from the master assessment run of 26 September 2026 (a fresh
company created through the desktop against an empty PostgreSQL database) and
from the current source.

---

## B1 — A new company cannot issue its first invoice or bill — **RESOLVED 28 September 2026**

**Affected workflow**: every trade document. Sales → Invoices, Purchases →
Bills, and therefore receivables, payables and most reports.

**Classification**: ENGINEERING DEFECT (missing desktop surface for existing
API capability).

**Evidence when raised**: a company created and set up entirely through the
desktop — six ledger accounts, an accounting period, a bank account, a customer
and a supplier — saved a 1,000.00 invoice draft, and pressing **Post** returned
on screen:

> Configure the explicit receivable and payable accounts before posting.

The invoice stayed `Draft` with no journal, and the desktop contained no
screen, IPC channel or bridge method for `organization_accounting_settings`.

**Resolution**: the existing `GET`/`PUT /accounting-settings` capability is now
wired through the secure boundary (two fixed IPC channels, a typed bridge
namespace, main-process shape checks) and surfaced inside the existing Chart of
accounts workspace: a company that has not chosen its control accounts is told
so, and chooses its own receivable and payable accounts. Nothing is guessed
from an account's code, name or type.

**Verified**: the original failing workflow was repeated from an empty database
— company created in the desktop, control accounts chosen in the product, the
first invoice issued with no error, a second invoice drafted, reopened and
issued, 400.00 and 600.00 received, reports read back, Electron restarted and
the settled invoice unchanged. No SQL was used for any user step.

## B2 — Six approved navigation destinations have no screen

**Affected workflow**: Tax Overview, Tax Transactions, Tax Review, AI
Accountant, Settings → Company, Settings → Users & Access.

**Classification**: REQUIRES PROJECT OWNER CONFIRMATION (scope decision), with
an engineering consequence for B1 and B3.

**Evidence**: the master run enumerated navigation entries rendered as inert
text rather than links: `["Tax Overview","Tax Transactions","Tax Review","AI
Accountant","Company","Users & Access"]`. This matches
`renderer/app/navigation.ts`, where those children carry no route.

**Consequence**: the sidebar advertises six destinations the product does not
have. Two of them are the project's stated differentiators (Tax screens, AI
Accountant), and one (Company) is where the missing configuration from B1 would
naturally live. Users cannot manage company settings or users at all from the
desktop.

**Required resolution**: an owner decision per destination — build it, or remove
it from the MVP navigation contract so the product does not promise it.

**Verification afterwards**: every visible navigation destination either opens a
working screen or is absent.

---

## B3 — A posted expense cannot be corrected anywhere in the product

**Affected workflow**: Purchases → Expenses.

**Classification**: REQUIRES PROJECT OWNER CONFIRMATION (carried forward from
the direct-expense phase).

**Evidence**: `recordExpense` posts immediately with `payment_status = 'paid'`;
the desktop offers no edit, void or reversal control on an expense, and no API
route exists for one. Invoices and bills at least have `Void draft` before
posting; a direct expense has no draft state at all.

**Consequence**: a mistyped amount, a wrong account or a wrong date on a
directly recorded expense is permanent through the product. The only remedies
are outside the application. For a small business recording day-to-day costs,
this is a realistic and frequent mistake.

**Required resolution**: an owner decision on the correction model (reversal
entry, credit note, draft-then-post, or documented manual procedure), then
implementation.

**Verification afterwards**: a user can correct a mistaken expense through the
product, and the correction is visible in the ledger and reports.

---

## Not blockers, recorded elsewhere

The known accounting and tax questions (current-period earnings presentation,
direct-expense account eligibility, VAT rounding, VAT-inclusive pricing, bill
input tax, zero-rated/exempt, withholding, transition, registration/filing) do
not stop the supported scope from working, provided the product does not claim
more than it does. They are listed in
[mvp-full-assessment.md](mvp-full-assessment.md) under Required Decisions.
