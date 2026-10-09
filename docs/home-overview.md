# Home: the financial overview

Home is the visual north star for the product. It follows the approved
reference image at `docs/design-reference/home-dashboard.png` — its layout,
proportions, spacing, typography and restraint, never its fictional branding
or its invented figures.

## The rule this page establishes

- Soft neutral workspace, white surfaces, one deep-green accent.
- A page header with an eyebrow, a display title, one sentence of context and
  real actions on the right.
- A row of restrained summary cards, then an asymmetric grid: a wider primary
  column and a narrower secondary one.
- Comfortable spacing: 28–32px page padding, 24px between sections, 16–20px
  between cards, 20px inside them, 44px overview table rows.
- **Every figure comes from the accounting service.** Nothing on this page is
  a placeholder, a sample or a renderer-side accounting calculation.

## What is shown, and where it comes from

| Area | Real source | Permission |
| --- | --- | --- |
| Cash & bank | `GET /reports/trial-balance` at the period end, limited to the ledger accounts the company's bank accounts post to (`GET /bank-accounts`) | `reports.view` + `bank_accounts.view` |
| Receivables | `GET /reports/receivables-ageing` — supported outstanding, plus the overdue buckets as a chip | `reports.view` |
| Payables | `GET /reports/payables-ageing` — the same shape | `reports.view` |
| Net profit / Net loss | `GET /reports/profit-loss` for the working period, with revenue and expenses as supporting detail | `reports.view` |
| Recently posted | `GET /journals?status=posted&limit=6` | `journals.view` |
| Needs attention | Draft counts from `GET /invoices`, `GET /bills`, `GET /journals` (status `draft`) and the trial balance's own balanced flag | per module |
| Cash & bank accounts | `GET /bank-accounts` with each account's balance taken from the trial balance | `bank_accounts.view` |
| Period result | `GET /reports/profit-loss` totals | `reports.view` |

Every card links to the screen its figure comes from, so a number is always
one click from the workings behind it.

## Deliberately not implemented

- **No cash-flow chart.** The API exposes no time series for inflow/outflow,
  and inventing one would mean inventing data. The reference's chart is
  therefore absent rather than faked.
- **No upcoming bills schedule, reconciliation health or month-end close
  panel.** Those need capabilities the accounting service does not expose
  today. They are layout ideas from the reference, not product scope.
- **No quick-action menu.** Creating a document starts from its own register,
  where the structured form lives; a menu would only duplicate navigation.

## States

- **Loading** — a card reserves its space with a quiet shimmer and the word
  "Loading…". No zero, no sample figure, no reflow when the answer arrives.
- **Unavailable** — a failed report says "Unavailable" in its own card with a
  *Try again* action; the rest of the page keeps working. A failed figure
  never becomes a zero.
- **Empty** — a company with nothing posted yet gets an explanatory empty
  state inside the card ("Nothing posted yet…"), never fabricated rows.
- **Without the reports permission** — the summary row is replaced by one
  sentence explaining that the figures come from the reporting service, and
  the areas the membership can open are still shown.
- **Service down** — handled by the shell's existing connection state and the
  identity screen; Home itself does not try to interpret a global outage.

## Verification

`npm run shots:home` captures Home at 1440×900, 1920×1080 and 1366×768
against the disposable API and asserts there is no horizontal overflow and no
console problem at any of them. Screenshots land in `.artifacts/home-*.png`
for comparison with the reference.
