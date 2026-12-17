# Nigerian tax source register

Every authoritative source relied on for a rule this MVP implements. Nothing is
recorded here from memory, from commentary or from a summary: each entry was
read during implementation, and the text quoted is short and referenced.

Verified on: **26 September 2026**.

## S1 — Nigeria Tax Act, 2025 (Act No. 7)

|                   |                                                                                                                                                                                                                                    |
| ----------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Issuing authority | National Assembly of the Federal Republic of Nigeria; published by The Federal Government Printer, Lagos                                                                                                                           |
| Publication       | Federal Republic of Nigeria Official Gazette, **26 June 2025**, Vol. 112, Government Notice No. 26, supplement Act No. 7, pages **A387–A596**                                                                                      |
| Commencement      | **[1st January, 2026]**, stated in the Act's own commencement bracket on the first page of the enacting text                                                                                                                       |
| Copies read       | National Assembly: `https://nass.gov.ng/documents/download/11249` — the text used for every quotation below. Also published by the Nigeria Revenue Service at `https://www.nrs.gov.ng/uploads/NIGERIA_TAX_ACT_2025_ef6bb812a5.pdf` |
| Status            | In force from 1 January 2026                                                                                                                                                                                                       |

### Provisions relied on

| Section                                  | What it says (short quotation / summary)                                                                                                                                                                                                                                             | Rule it supports                                               |
| ---------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------- |
| s.147                                    | "Subject to the provisions of Part IX of this Chapter, VAT shall be charged on the value of all taxable supplies at the rate of **7.5%**."                                                                                                                                           | `NG_VAT_STANDARD` — the rate                                   |
| s.148(1)(a)                              | For a money consideration, the value of a taxable supply is "the amount which with the addition of the VAT chargeable is equal to the consideration"; s.148(1)(b) uses market value where the consideration is not money; s.148(3) uses arm's-length value between connected persons | `NG_VAT_STANDARD` — the base                                   |
| s.146(1)                                 | A taxable supply is deemed to take place "at the time an invoice or receipt is issued by the supplier, or where goods are delivered or made available for use, or payment is due to or received by the supplier … whichever occurs first"                                            | `NG_VAT_STANDARD` — the tax point                              |
| s.155(4)–(5)                             | Input tax is deductible where it "was incurred for the purpose of consumption, use or supply in the course of making taxable supplies", with apportionment where a supply is used for both taxable and non-taxable supplies, and a five-year limit                                   | Why **no purchase-side rule was implemented**                  |
| Part IX of Chapter Six and its schedules | Exemptions, zero-rating and the boundaries of "taxable supply"                                                                                                                                                                                                                       | Why **classification is asserted by the user**, never inferred |

### Interpretation notes

- **Tax-exclusive entry.** The product records a line's amount as the value of
  the supply and adds VAT to it. Under s.148(1)(a) the consideration is the
  value plus the VAT chargeable, so a tax-exclusive entry and this reading agree
  arithmetically. Whether a company's own prices are quoted inclusive of VAT
  (so that the entered figure is the consideration and the value must be
  derived from it) is a product and accounting question, not a statutory one:
  **REQUIRES ACCOUNTANT CONFIRMATION**, and tax-inclusive pricing is not
  supported.
- **Rounding.** The Act prescribes no rounding of a VAT amount. Nothing was
  invented: the implemented rule is `exact` at the project's four-decimal money
  scale, and a base whose 7.5% is not exact at that scale produces **no figure
  at all** rather than a rounded one. A rounding policy is
  **REQUIRES ACCOUNTANT CONFIRMATION**.
- **Who must charge.** Whether a particular organization is a taxable person
  required to charge VAT is not determined by the Act alone and is not held in
  the product's data. The rule is therefore offered as a treatment a user
  chooses, never applied automatically.

## Sources consulted but not relied on

Search results and commentary (law-firm alerts, news and explanatory articles)
were used only to locate the gazette and the official copies of the Act. **No
rule in this system rests on any of them**, and none is cited as authority.

## Not yet sourced

| Question                                                             | Needed for                                                 | Status                                                                                                             |
| -------------------------------------------------------------------- | ---------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| VAT registration and filing obligations, thresholds and returns      | deciding automatically whether an organization charges VAT | Nigeria Tax Administration Act, 2025 (Act No. 5) not read for this phase — **REQUIRES VERIFIED TAX SPECIFICATION** |
| Deductibility and apportionment of input tax in this product's terms | a purchase-side (bill) VAT rule                            | s.155 read; the facts it depends on are not in the data model — **REQUIRES ACCOUNTANT CONFIRMATION**               |
| Withholding tax on payments                                          | any withholding rule                                       | not sourced in this phase — **REQUIRES VERIFIED TAX SPECIFICATION**                                                |
| Statutory remittance and filing deadlines                            | showing due dates                                          | not sourced; nothing is displayed — **REQUIRES VERIFIED TAX SPECIFICATION**                                        |
| Transitional treatment across the 2025/2026 reform                   | documents dated before 1 January 2026                      | not sourced; the rule simply does not apply before its commencement — **REQUIRES VERIFIED TAX SPECIFICATION**      |
