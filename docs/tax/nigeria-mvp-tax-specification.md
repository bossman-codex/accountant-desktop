# Nigerian MVP tax specification

The tax rules this MVP actually implements, and the rules it deliberately does
not. Authority for every figure is in
[nigeria-tax-source-register.md](nigeria-tax-source-register.md); the
field-by-field rule definitions are in
[nigeria-mvp-tax-rule-matrix.md](nigeria-mvp-tax-rule-matrix.md); what was
verified and how is in
[nigeria-mvp-tax-verification-report.md](nigeria-mvp-tax-verification-report.md).

## What is implemented

**One rule: Nigerian value added tax at the standard rate, on sales invoices.**

> Nigeria Tax Act, 2025 (Act No. 7), s.147: "Subject to the provisions of Part
> IX of this Chapter, VAT shall be charged on the value of all taxable supplies
> at the rate of 7.5%." Commencement: 1 January 2026.

- **Base**: the line's net amount — the value of the supply (s.148).
- **Rate**: 7.5%.
- **Tax point**: the invoice (s.146 makes the issue of an invoice a tax point).
- **Accounting**: receivable debited with the gross, revenue credited with the
  value, the organization's VAT payable account credited with the tax. The tax
  is never revenue.
- **Effective from** 1 January 2026, with no end date. A document dated before
  commencement cannot use it.

## How applicability is decided

The system does **not** decide whether a supply is taxable. It cannot: whether
a supply is standard-rated, zero-rated, exempt or outside the scope turns on
Part IX and its schedules, and whether the organization must charge VAT turns
on registration facts the product does not hold.

So the rule is offered as a **treatment a person chooses on a line**. Choosing
"VAT (standard rate)" is the user's assertion that this supply is a standard-
rated taxable supply of a taxable person. The engine then supplies the rate,
the base and the accounting deterministically. Nothing is inferred from a
description, a customer name or an account.

An organization with no verified rule has no tax options at all and its
documents stay untaxed — which is how every earlier accounting phase was
proved.

## Rounding: refuse rather than guess

The Act prescribes no rounding. The rule is therefore `exact` at the project's
four-decimal money scale: if 7.5% of the base is not exact at that scale, the
engine returns **no amount** and the document is refused with a readable
message, instead of silently rounding. Adopting a rounding policy is
**REQUIRES ACCOUNTANT CONFIRMATION**.

## Effective dates and history

- Rules carry `effectiveFrom` / `effectiveTo` and a version; the option list is
  filtered by the **document's own date**, never by today's date.
- A verified rule is immutable in the database (a trigger refuses updates), so
  a rate cannot be edited under transactions that already used it. A change
  means a new version with its own effective date.
- A posted document keeps the tax result it was posted with, together with the
  rule id, version and a snapshot of the rule.

## Provisioning a statutory rule

A verified rule is set up once, per organization, by someone holding the tax
permission, through `database/tax/provision-nigeria-vat.ts` in the API
repository. There is deliberately **no HTTP route and no desktop screen** for
creating statutory rules: an ordinary user cannot write tax law into the
system. Provisioning requires the organization's VAT payable account and an
owner approval reference, and it is refused a second time.

## What is not implemented, and why

| Not implemented                                  | Reason                                                                                                                        | Classification                      |
| ------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------- | ----------------------------------- |
| VAT on bills (input tax)                         | s.155 makes deduction depend on the purpose of the purchase and requires apportionment; neither fact exists in the data model | REQUIRES ACCOUNTANT CONFIRMATION    |
| VAT on direct expenses                           | no expense document type in the engine's applicability model, plus the input-tax question above                               | REQUIRES VERIFIED TAX SPECIFICATION |
| Zero-rated / exempt treatments                   | classification of supplies cannot be determined deterministically here                                                        | REQUIRES VERIFIED TAX SPECIFICATION |
| Withholding tax                                  | not sourced; base, trigger, settlement and evidence semantics all undetermined                                                | REQUIRES VERIFIED TAX SPECIFICATION |
| Automatic applicability from registration status | the organization model holds no registration status or turnover                                                               | REQUIRES PROJECT OWNER CONFIRMATION |
| Filing, remittance, deadlines                    | out of scope; nothing is claimed or shown                                                                                     | not implemented                     |

## Known gaps in the surrounding product

- The desktop has **no Tax Overview, Tax Transactions or Tax Review screens**
  yet — those navigation entries remain pending. The tax results, evaluations
  and review states exist in the service and are visible through the documents
  and the financial reports.
- Because there is no tax screen, a document that requires tax review can be
  seen only as a refusal to post, with its reason.
