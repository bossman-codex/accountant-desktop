# Nigerian MVP tax rule matrix

One implemented rule, and the rules considered and deliberately not
implemented. Evidence references point at
[nigeria-tax-source-register.md](nigeria-tax-source-register.md).

## Implemented

### `NG_VAT_STANDARD` — value added tax, standard rate

| Field                                  | Value                                                                                                                                                                 |
| -------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Tax type                               | `vat`                                                                                                                                                                 |
| Rule code                              | `NG_VAT_STANDARD` (jurisdiction `NG`), version 1                                                                                                                      |
| Effective from                         | **2026-01-01** (the Act's own commencement)                                                                                                                           |
| Effective to                           | none                                                                                                                                                                  |
| Applicable document type               | **sales invoice only**                                                                                                                                                |
| Applicable transaction                 | a supply the person entering the document states is a standard-rated taxable supply (line classification `NG_VAT_STANDARD_RATED_SUPPLY`)                              |
| Taxpayer preconditions                 | none are evaluated by the system; choosing the treatment is the assertion that the organization charges VAT on this supply                                            |
| Counterparty preconditions             | none evaluated; no attribute of a customer is inferred                                                                                                                |
| Supply preconditions                   | none inferred from the description; the classification comes from the chosen treatment                                                                                |
| Exemption / zero-rating / out of scope | **not modelled**: a supply that is not standard-rated is entered with no tax                                                                                          |
| Tax base                               | the line's own net amount (`line_subtotal`) — the value of the supply under s.148(1)(a)                                                                               |
| Rate / formula                         | base × **7.5%** (s.147)                                                                                                                                               |
| Rounding                               | `exact` at 4 decimals. No statutory rounding exists, so a base whose 7.5% is not exact at that scale yields no amount and the document is refused rather than rounded |
| Tax point / trigger                    | document-triggered: the tax is determined when the invoice is entered and fixed when it is posted (s.146 makes the issue of the invoice a tax point)                  |
| Recoverability                         | not applicable — this is output tax                                                                                                                                   |
| Accounting treatment                   | `output_tax`: receivable is debited with the gross, revenue credited with the value, the organization's VAT payable account credited with the tax                     |
| Account mapping                        | the organization's own VAT payable account, supplied when the rule is provisioned; never hardcoded                                                                    |
| Reporting classification               | a liability of the organization; it is not revenue                                                                                                                    |
| Evidence                               | S1 s.147, s.148, s.146                                                                                                                                                |
| Verification status                    | **VERIFIED** (provenance stored on the rule and the code)                                                                                                             |
| Implementation status                  | implemented and tested                                                                                                                                                |
| Tests                                  | `api/tests/nigeria-vat-acceptance.test.ts` (10 subtests); desktop `tests/books.test.tsx` (rate presentation); Electron `vat-acceptance-electron.cjs` (36 steps)       |

## Considered and not implemented

| Candidate                                        | Why not                                                                                                                                                                                                                       | Status                                                                                                            |
| ------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| VAT on supplier bills (input tax)                | s.155 makes deduction depend on the purpose of the purchase and requires apportionment between taxable and non-taxable supplies. The product holds neither fact, and guessing would misstate both the payable and the expense | **REQUIRES ACCOUNTANT CONFIRMATION**                                                                              |
| VAT on direct expenses                           | the tax engine has no expense document type in its applicability model, and the accounting treatment shares the input-tax question above                                                                                      | **REQUIRES VERIFIED TAX SPECIFICATION**                                                                           |
| Zero-rated and exempt treatments                 | the boundaries live in Part IX and its schedules and depend on classifying the supply, which nothing in the data model can do deterministically                                                                               | **REQUIRES VERIFIED TAX SPECIFICATION**                                                                           |
| Withholding tax                                  | not sourced in this phase; its base, trigger, gross/net settlement and certificate semantics are all undetermined here                                                                                                        | **REQUIRES VERIFIED TAX SPECIFICATION**                                                                           |
| Automatic applicability from registration status | the organization model holds no VAT registration status or turnover, and the registration rules live in the Administration Act, which was not read                                                                            | **REQUIRES PROJECT OWNER CONFIRMATION** (whether to capture the fact) and **REQUIRES VERIFIED TAX SPECIFICATION** |
| Filing, remittance and deadlines                 | out of scope for this phase; nothing is claimed or displayed                                                                                                                                                                  | not implemented                                                                                                   |
