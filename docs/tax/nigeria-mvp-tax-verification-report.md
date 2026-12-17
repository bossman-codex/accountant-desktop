# Nigerian MVP tax verification report

## Rule: `NG_VAT_STANDARD` — value added tax, standard rate

**Official sources**

- Nigeria Tax Act, 2025 (Act No. 7), Federal Republic of Nigeria Official
  Gazette, 26 June 2025, Government Notice No. 26, pages A387–A596. Text read
  from the National Assembly's published copy
  (`nass.gov.ng/documents/download/11249`); the Nigeria Revenue Service
  publishes the same Act at `nrs.gov.ng`.
- s.147 (rate), s.148 (value of taxable supplies), s.146 (time of supply),
  s.155 (input tax — read, and the reason no purchase rule was implemented).

**Effective date**

1 January 2026, the Act's own commencement. The rule carries
`effectiveFrom = 2026-01-01` and no end date.

**Why it applies**

It applies to a sales invoice line that the person entering it marks as a
standard-rated taxable supply. The system asserts nothing about the supply or
the organization's registration; the user's choice of treatment is the
assertion, and the rule supplies rate, base and accounting deterministically.

**Implemented formula**

`tax = line net amount × 0.075`, computed in integer units at the project's
four-decimal money scale. No floating-point arithmetic is involved. If the
product is not exact at that scale, no amount is produced and the document is
refused (no rounding is invented).

**Accounting treatment**

`output_tax`. For a 1,000.00 taxable supply:

| Account                                      | Debit      | Credit     |
| -------------------------------------------- | ---------- | ---------- |
| Trade receivables                            | 1,075.0000 |            |
| Consulting revenue (the value of the supply) |            | 1,000.0000 |
| VAT payable (the organization's own account) |            | 75.0000    |

Total debits equal total credits. The tax is a liability, never revenue, and
the customer's receipt settles the gross 1,075.00 without recomputing tax.

**Tests**

- `api/tests/nigeria-vat-acceptance.test.ts` — 10 subtests, database-backed:
  calculation and posting; the receipt settling the gross without re-taxing;
  the option absent on 31 December 2025 and present on 1 January 2026, with a
  2025 document refused the rule; the sales rule not offered on bills; a
  verified rule immutable in the database and the posted document stable;
  exact bases computed and awkward bases refused rather than rounded;
  organization isolation of rules; provisioning refused twice and refused
  without the tax permission; and the stored provenance, effective date and
  version.
- `tests/books.test.tsx` (desktop) — the rate is presented as a percentage
  from the service's ratio.
- `vat-acceptance-electron.cjs` — 36 steps in real Electron: only the verified
  treatment offered, 75.00 on 1,000.00, total 1,075.00, no rule identifier on
  screen, reports and balance sheet correct, receipt settles the gross, and
  everything unchanged after a restart.

**Unresolved questions**

- Rounding policy where 7.5% is not exact at four decimals —
  **REQUIRES ACCOUNTANT CONFIRMATION**.
- Whether entered prices may be VAT-inclusive —
  **REQUIRES ACCOUNTANT CONFIRMATION**.
- Whether the product should capture VAT registration status and apply the
  rule automatically — **REQUIRES PROJECT OWNER CONFIRMATION** and
  **REQUIRES VERIFIED TAX SPECIFICATION** (registration rules live in the
  Nigeria Tax Administration Act, 2025, not read in this phase).
- Transitional treatment for documents spanning the 2025/2026 reform —
  **REQUIRES VERIFIED TAX SPECIFICATION**.

## Rules considered and not implemented

Input tax on bills, VAT on direct expenses, zero-rated and exempt treatments,
withholding tax, filing and remittance: see
[nigeria-mvp-tax-rule-matrix.md](nigeria-mvp-tax-rule-matrix.md). None of them
is implemented, and none is presented in the product as available.
