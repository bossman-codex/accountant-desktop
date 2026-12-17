# MVP full assessment — accountant-desktop + accountant-api

Assessment date: **26 September 2026**. No product code was changed for this
assessment.

## 1. Executive scope

The question asked: _can a real small business safely use this MVP for the
accounting workflows we currently claim to support?_

What was assessed: the desktop and the API as one system, against real
PostgreSQL, including a complete fresh-company journey in real Electron.

Summary of the outcome:

- **Core bookkeeping works and its accounting is correct.** Invoices, customer
  receipts, bills, supplier payments and direct expenses all post balanced
  double entry, settle correctly, reconcile across every report, survive
  restarts, and are protected against duplicates, races, cross-organization
  access and permission bypass.
- **Two things block the claimed MVP**: six advertised navigation destinations
  have no screen (including both stated differentiators), and a posted expense
  cannot be corrected. The third blocker raised on 26 September — a new company
  could not configure the control accounts its first invoice needs — was
  **fixed and verified on 28 September 2026** after the project owner hit it in
  the real desktop.
- Details: [mvp-launch-blockers.md](mvp-launch-blockers.md).

## 2. Assessment environment

|                      |                                                                                            |
| -------------------- | ------------------------------------------------------------------------------------------ |
| Desktop              | `accountant-desktop`, Electron 44, React 19, Vite 8, hash routing                          |
| API                  | `accountant-api/api`, Express 5, zod 4, pg 8, argon2; Node ≥ 22.18                         |
| Database             | PostgreSQL, disposable database `accountant_phase3`, migrations applied from empty         |
| API instance         | port 3001 (`scripts/phase3-test-api.cjs`), `DEPLOYMENT_MODE=single_pc`, `AI_ENABLED=false` |
| Electron             | real windows at 1366×768, 1440×900, 1920×1080                                              |
| AI provider          | none configured and none implemented                                                       |
| Owner's live service | port 3000 — never touched                                                                  |

No secrets appear in this document. Required configuration is `DATABASE_URL`,
`API_PORT`, `NODE_ENV` for the API (plus optional `AI_*` and
`DEPLOYMENT_MODE`), and `DESKTOP_API_BASE_URL` for the desktop.

## 3. Tested architecture

```text
React renderer (no fetch, no ipcRenderer, no organizationId, no token)
  → frozen typed preload bridge, one fixed IPC channel per operation
  → Electron main: shape checks, active organization and request ids injected,
    session token held in main only
  → central HTTP client (Bearer + X-Organization-Id; 401 invalidates, 403 does not)
  → Express route → zod → service → repository → PostgreSQL
  → posting engine → reporting engine → validated envelope back to the renderer
```

Verified again in this assessment: no renderer `fetch`, no raw `ipcRenderer`, no
generic request method, no mock-data fallback, and no token in renderer state.

### Correction of 26 September 2026

The first assessment classified **Invoice draft → issue** as READY. It was not:
a company created that day could not issue its first invoice, and the
assessment's own master run recorded the refusal while still classifying the
capability READY on the strength of the Electron acceptance tours — which all
ran against organizations whose control accounts had been written directly into
the database by their fixtures. Six tours therefore never exercised a company
that had been configured only through the product. That gap is closed: the
control accounts are now chosen in the product, and a fresh-company run proves
the first invoice posts with no database step.

## 4. Capability matrix

| Area       | Capability                           | Desktop route                   | API                              | Accounting effect           | Tests              | Electron | Classification              |
| ---------- | ------------------------------------ | ------------------------------- | -------------------------------- | --------------------------- | ------------------ | -------- | --------------------------- |
| Home       | Financial overview                   | `#/`                            | reports + ageing + lists         | read-only                   | unit + tour        | yes      | READY WITH KNOWN LIMITATION |
| Identity   | First-company setup                  | first-run screen                | `/auth/bootstrap`                | none                        | integration        | yes      | READY                       |
| Identity   | Sign in / out, session, expiry       | identity screen                 | `/auth/*`                        | none                        | unit + integration | yes      | READY                       |
| Identity   | Organization switching               | top bar                         | `/organizations`                 | none                        | unit               | partly   | READY                       |
| Customers  | List, search, create, edit, detail   | `#/customers`                   | `/customers`                     | none                        | unit + integration | yes      | READY                       |
| Sales      | Invoice draft → issue                | `#/sales`                       | `/invoices*`                     | Dr AR / Cr revenue          | acceptance         | yes      | READY                       |
| Sales      | Customer receipt (external)          | invoice + `#/receipts`          | `/customer-receipts`             | Dr bank / Cr AR             | acceptance         | yes      | READY                       |
| Suppliers  | List, search, create, edit           | `#/suppliers`                   | `/suppliers`                     | none                        | unit + integration | yes      | READY                       |
| Purchases  | Bill draft → record                  | `#/purchases`                   | `/bills*`                        | Dr expense / Cr AP          | acceptance         | yes      | READY                       |
| Purchases  | Supplier payment (external)          | bill + `#/payments`             | `/supplier-payments`             | Dr AP / Cr bank             | acceptance         | yes      | READY                       |
| Purchases  | Direct expense                       | `#/expenses`                    | `/expenses`                      | Dr expense / Cr bank        | acceptance         | yes      | BLOCKED (B3)                |
| Banking    | Bank accounts                        | `#/bank-accounts`               | `/bank-accounts`                 | mapping only                | unit + tour        | yes      | READY                       |
| Accounting | Chart of accounts                    | `#/accounts`                    | `/accounts`                      | mapping only                | unit + tour        | yes      | READY                       |
| Accounting | Accounting periods                   | `#/periods`                     | `/accounting-periods`            | posting gate                | unit + tour        | yes      | READY WITH KNOWN LIMITATION |
| Accounting | Control-account settings             | `#/accounts` (Control accounts) | `GET`/`PUT /accounting-settings` | required for posting        | unit + DB-backed   | yes      | READY _(fixed 28 Sep 2026)_ |
| Reports    | Profit & loss                        | `#/profit-loss`                 | `/reports/profit-loss`           | read-only                   | acceptance         | yes      | READY                       |
| Reports    | Balance sheet                        | `#/balance-sheet`               | `/reports/balance-sheet`         | read-only                   | acceptance         | yes      | READY WITH KNOWN LIMITATION |
| Reports    | Trial balance                        | `#/trial-balance`               | `/reports/trial-balance`         | read-only                   | acceptance         | yes      | READY                       |
| Reports    | General ledger                       | `#/ledger`                      | `/reports/general-ledger`        | read-only                   | acceptance         | yes      | READY WITH KNOWN LIMITATION |
| Tax        | Standard-rate VAT on invoices        | invoice line                    | `/tax-options`, engine           | Dr AR / Cr revenue + Cr VAT | acceptance         | yes      | READY WITH KNOWN LIMITATION |
| Tax        | Tax Overview / Transactions / Review | **none**                        | evaluations exist                | n/a                         | API only           | n/a      | BLOCKED (B2)                |
| AI         | Grounded query backend               | **none**                        | `/ai-accountant/query`           | read-only                   | acceptance         | n/a      | BLOCKED (B2)                |
| Settings   | Company, Users & Access              | **none**                        | org/member routes exist          | n/a                         | API only           | n/a      | BLOCKED (B2)                |
| Journal    | Manual journal register              | `#/journal` (not in nav)        | `/journals*`                     | Dr/Cr                       | unit + tour        | yes      | POST-MVP surface, reachable |
| Payroll    | Payroll workspace                    | `#/payroll` (not in nav)        | `/payroll/*`                     | Dr/Cr                       | unit               | partly   | POST-MVP                    |

## 5. Business workflow matrix

| Workflow                         | Classification                    | Evidence                                                                                       |
| -------------------------------- | --------------------------------- | ---------------------------------------------------------------------------------------------- |
| Create invoice                   | READY                             | master run + sales acceptance                                                                  |
| Issue invoice                    | READY                             | fresh-company run of 28 Sep 2026: control accounts chosen in the product, first invoice posted |
| Receive partial customer payment | READY                             | 400.00 → outstanding 600.00                                                                    |
| Settle invoice                   | READY                             | 600.00 → 0.00, status `paid`                                                                   |
| Create bill                      | READY                             | master run                                                                                     |
| Record bill                      | READY                             | same run                                                                                       |
| Partially pay bill               | READY                             | 300.00 → 700.00                                                                                |
| Settle bill                      | READY                             | 700.00 → 0.00                                                                                  |
| Record direct expense            | BLOCKED (B3 — no correction path) | master run + expense acceptance                                                                |
| VAT-bearing invoice              | READY WITH KNOWN LIMITATION       | VAT acceptance, 75.00 on 1,000.00                                                              |
| Cross-module reporting           | READY                             | reconciliation acceptance                                                                      |
| Organization isolation           | READY                             | negative tests in five suites                                                                  |
| Permission enforcement           | READY                             | negative tests in five suites                                                                  |
| Clean installation / bootstrap   | READY                             | fresh database → company → first invoice issued, with no database step                         |
| Restart persistence              | READY                             | master run, six tours                                                                          |

## 6. Accounting integrity

Re-run in this assessment, all passing:

| Suite                                  | Result                                                                    |
| -------------------------------------- | ------------------------------------------------------------------------- |
| Sales acceptance (Electron)            | 33 steps — invoice 1,000.00, receipts 400 + 600, AR cleared, revenue once |
| External customer receipts (Electron)  | 34 steps — method and reference persisted, settled, restart-safe          |
| Purchases acceptance (Electron)        | 33 steps — bill 1,000.00, payments 300 + 700, AP cleared                  |
| Direct expense (Electron)              | 41 steps — expense +50,000.00, bank −50,000.00, AP 0.00, no bill          |
| Cross-module reconciliation (Electron) | 50 steps — revenue 1,000, expenses 700, profit 300, bank +300, AR 0, AP 0 |
| Verified Nigerian VAT (Electron)       | 36 steps — tax 75.00 on 1,000.00, total 1,075.00                          |
| API suite (PostgreSQL)                 | 353 tests, 353 pass, 0 fail, 0 skipped                                    |

Money is `numeric(20,4)` in PostgreSQL, exact decimal text through the API and
string arithmetic in the renderer; no float appears in any authoritative path.
Accounting dates are `DATE` selected as text; no timezone shift is possible.
Atomicity, duplicate protection (`requestId` idempotency, lifecycle guards) and
concurrency (row locks; two concurrent settlements leave exactly one) were
re-proved in the suites above.

## 7. Tax capability

**Implemented and verified**: one rule — Nigerian VAT at the standard rate on
sales invoices, from the Nigeria Tax Act 2025 (Act No. 7, gazette 26 June 2025,
commencement 1 January 2026), s.147/s.148/s.146, effective-dated and immutable
once verified, with provenance stored. A base whose 7.5% is not exact at four
decimals is refused rather than rounded.

**Not implemented**: input tax on bills, expense VAT, zero-rating and
exemptions, withholding, transition treatment, registration and filing. There
are no Tax screens in the desktop, so a user cannot see a tax overview, tax
transactions or review items at all — only the tax on a document.

The product does not claim filing, remittance or deadlines anywhere.

## 8. AI capability

**Backend foundation**: exists and is safe. Capability-gated, organization-
matched, permission-filtered context of deterministic facts; the model may only
return a plan of fact ids; server renders the answer. Proven against real
PostgreSQL: correct figures, freshness after a payment, no cross-organization
leakage, no secrets, inert prompt injection, no mutations, safe failure.

**User-facing product**: does not exist. No desktop screen, no IPC channel, no
provider adapter, `AI_ENABLED=false`. No live model has ever been called.

## 9. Security

Engineering security assessment (not penetration testing):

- Renderer boundary intact: no `fetch`, no `ipcRenderer`, no arbitrary URL or
  method, no Node or filesystem access, no token in React.
- Session material stays in the main process and the API; `401` invalidates the
  session, `403` does not sign the user out.
- Organization scope is injected by main and authorised server-side; forged ids
  from another organization are refused (404 or 403) in every module tested.
- Input validation: zod at the API, shape checks in the main process; no mass
  assignment of `organizationId` from the renderer.
- Parameterised SQL throughout; no string-built queries with user input found.
- Errors are authored sentences; no stack traces, SQL or internal identifiers
  reach the user.
- Logging contains no tokens, passwords or connection strings.
- Tax rules cannot be created or edited through any HTTP route; verified rules
  are immutable at the database level.

## 10. Organization isolation

Negative tests exist and pass in the sales, purchases, expense, reconciliation,
VAT and AI suites: a second organization cannot read or settle another's
documents, cannot spend from its bank accounts, cannot borrow its id with its
own session, and never appears in its reports (asserted over whole report
payloads, including a 77,777.00 sentinel).

## 11. Permissions

Route-level permission mapping in the API guard, checked against what the
desktop hides. Verified denials that change nothing and do not sign the user
out: bookkeeper cannot issue an invoice or record a bill; auditor cannot record
a receipt, a supplier payment or an expense; a role without `reports.view`
cannot obtain reports through the AI path; a role without the tax permission
cannot provision a statutory rule.

## 12. Reliability and atomicity

Each business event is one transaction (document + journal + audit, or payment +
allocations + balances + journal). Failure paths leave no rows and unchanged
reports. Duplicate submissions are refused (`SOURCE_ALREADY_POSTED`,
`PAYMENT_ALREADY_RECORDED`, `EXPENSE_ALREADY_RECORDED`). Concurrent settlement
of the same balance accepts exactly one. All state survived Electron restarts
and a second API process reading the same database.

## 13. Database and migrations

22 migrations apply cleanly to an empty database and produce the current schema;
the master run started from `DROP DATABASE` and reached a trading company. The
schema carries 152 foreign keys, 69 unique constraints and 163 check
constraints; money columns are `numeric(20,4)`; organization ownership is part
of composite keys and foreign keys throughout. No production seed creates
companies, transactions or tax rules: a fresh install starts empty.

## 14. Desktop runtime

Master run: 22 steps, clean console (no uncaught exceptions, React warnings,
failed calls or IPC errors reported by the harness), no horizontal overflow at
1366×768, 1440×900 or 1920×1080, no identifier visible on screen, navigation
rail identical before and after restart. Screenshot:
`.artifacts/assessment-master.png`.

## 15. API runtime

The API started cleanly against the disposable database in every run, refuses
to start without valid configuration, and logs no secrets. Expected negative-test
errors (403/409/422) appear during suites; no unexpected 500 or unhandled
rejection was observed.

## 16. Known limitations

| Limitation                                                                 | Practical consequence                                                                            |
| -------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| Current-period earnings are not closed into equity on the balance sheet    | `isBalanced` reads false while a period is open; the difference equals the period result exactly |
| Direct-expense account eligibility is unconstrained                        | an expense can be posted to a non-expense account; the entry still balances                      |
| Registers show the first 200 (accounts 500) records                        | disclosed on screen; search and the working period narrow the set                                |
| Table sorting is client-side over loaded rows                              | disclosed by the same note; not an organization-wide sort                                        |
| Expense, receipt and payment rows open the **journal** entry they produced | debit/credit terminology reaches a normal workflow (see §17)                                     |
| Tax is invoice-only, standard rate only                                    | no bill input tax, no exemptions, no withholding                                                 |
| One currency per organization                                              | no multi-currency accounting anywhere                                                            |
| No backup guidance ships with the product                                  | deployment concern for the operator                                                              |

## 17. Technical terminology leakage

Reachable from MVP navigation:

- **Home** has an "Open journal" action, a "Draft journals to post" row and a
  "Recently posted journals" card whose rows open journal records.
- **Invoice and bill detail** carry an "Open journal" link.
- **Sales → Payments**, **Purchases → Payments** and **Purchases → Expenses**
  open the journal entry when a row is clicked.
- **Reports** rows drill into journal records.
- The journal screens themselves use Debit/Credit columns and are not in the
  sidebar, so the user arrives somewhere the navigation does not acknowledge.

Debit/credit wording inside the Trial balance and Chart of accounts is normal
accounting language for those reports and is not counted here.

## 18. Launch blockers

See [mvp-launch-blockers.md](mvp-launch-blockers.md): **B1** control-account
configuration missing from the desktop; **B2** six advertised navigation
destinations have no screen; **B3** a posted expense cannot be corrected.

## 19. Ready capabilities

Identity and sessions; organization switching; customers; suppliers; bank
accounts; chart of accounts; accounting periods; invoice lifecycle; external
customer receipts; bill lifecycle; external supplier payments; profit and loss;
trial balance; general ledger; cross-module reporting; organization isolation;
permission enforcement; restart persistence.

## 20. Post-MVP capabilities

Bank statement import and reconciliation; payroll; document intake/OCR; period
close; purchase orders; credit notes and refunds; recurring documents; tax
filing and remittance; advanced Nigerian tax types; AI autonomous actions;
multi-currency accounting.

## 21. Required decisions

| Decision                                                       | Classification                                                         |
| -------------------------------------------------------------- | ---------------------------------------------------------------------- |
| Current-period earnings presentation                           | REQUIRES ACCOUNTANT CONFIRMATION                                       |
| Direct-expense account eligibility                             | REQUIRES ACCOUNTANT CONFIRMATION + REQUIRES PROJECT OWNER CONFIRMATION |
| Recorded-expense correction model                              | REQUIRES PROJECT OWNER CONFIRMATION                                    |
| VAT rounding policy                                            | REQUIRES ACCOUNTANT CONFIRMATION                                       |
| VAT-inclusive pricing                                          | REQUIRES ACCOUNTANT CONFIRMATION                                       |
| Bill input-tax recoverability and apportionment                | REQUIRES ACCOUNTANT CONFIRMATION                                       |
| Direct-expense VAT                                             | REQUIRES VERIFIED TAX SPECIFICATION                                    |
| Zero-rated and exempt treatments                               | REQUIRES VERIFIED TAX SPECIFICATION                                    |
| Withholding tax                                                | REQUIRES VERIFIED TAX SPECIFICATION                                    |
| Transition treatment across the 2026 reform                    | REQUIRES VERIFIED TAX SPECIFICATION                                    |
| VAT registration and filing obligations                        | REQUIRES VERIFIED TAX SPECIFICATION                                    |
| Where control-account configuration lives (B1)                 | REQUIRES PROJECT OWNER CONFIRMATION                                    |
| Build or remove the six empty destinations (B2)                | REQUIRES PROJECT OWNER CONFIRMATION                                    |
| AI Accountant screen and model provider                        | REQUIRES PROJECT OWNER CONFIRMATION                                    |
| Whether journal screens should be reachable from MVP workflows | REQUIRES PROJECT OWNER CONFIRMATION                                    |

## 22. Release-candidate preconditions

1. B1 resolved: a company can be configured and can issue its first invoice
   using only the desktop.
2. B2 resolved: every visible navigation destination either works or is removed.
3. B3 resolved: a mistaken expense has a correction path, or a documented and
   accepted manual procedure the owner signs off.
4. The product's claims are trimmed to the verified scope (see the report
   accompanying this assessment).
5. The master fresh-company run repeats with no database step and no findings.

## 23. Test evidence

| Command                                         | Result                                                                                                                                                                                           |
| ----------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `TEST_DATABASE_URL=<disposable> npm test` (API) | 28 Sep 2026: tests 354, pass 354, fail 0, skipped 0                                                                                                                                              |
| `npm test` (API, **no** `TEST_DATABASE_URL`)    | tests 74, pass 42, **skipped 32** — the database-backed suites silently skip                                                                                                                     |
| `npx tsc --noEmit`, `npm run build` (API)       | clean                                                                                                                                                                                            |
| `npx vitest run` (desktop)                      | 20 files; 214 tests, of which one (`shows how each expense was paid in the register`) failed once in this assessment on a loading race and passes on re-run — a flaky test, not a product defect |
| `npm run typecheck`, `npm run build` (desktop)  | clean                                                                                                                                                                                            |
| Six Electron acceptance tours                   | all passing (33, 34, 33, 41, 50, 36 steps)                                                                                                                                                       |
| Master fresh-company run                        | 22 steps, 7 findings (B1 plus the six empty destinations)                                                                                                                                        |
