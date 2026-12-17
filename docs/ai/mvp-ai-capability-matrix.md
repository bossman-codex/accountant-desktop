# AI Accountant capability matrix (MVP)

What the AI Accountant can actually do today, classified honestly. Nothing
below is aspirational.

| Capability (backend)                              | Class                                                   | Authoritative source                                                                 | Status                                    |
| ------------------------------------------------- | ------------------------------------------------------- | ------------------------------------------------------------------------------------ | ----------------------------------------- |
| `FINANCIAL_SUMMARY`                               | READ / EXPLAIN                                          | trial balance, profit and loss, ageing and bank summaries from the reporting engine  | works, tested                             |
| `EXPLAIN_PROFIT_LOSS`                             | READ / EXPLAIN                                          | profit-and-loss report (optionally with a comparison period computed in the backend) | works, tested                             |
| `EXPLAIN_BALANCE_SHEET`                           | READ / EXPLAIN                                          | balance-sheet report, including its own review reasons                               | works, tested                             |
| `EXPLAIN_TRIAL_BALANCE`                           | READ / EXPLAIN                                          | trial-balance report and totals                                                      | works, tested                             |
| `EXPLAIN_GENERAL_LEDGER`                          | READ / EXPLAIN                                          | general-ledger report for a named account                                            | works                                     |
| `RECEIVABLES_ANALYSIS`                            | READ / EXPLAIN                                          | receivables ageing (explicit ageing basis required)                                  | works, tested                             |
| `PAYABLES_ANALYSIS`                               | READ / EXPLAIN                                          | payables ageing (explicit ageing basis required)                                     | works, tested                             |
| `RECONCILIATION_ANALYSIS`                         | READ / EXPLAIN                                          | bank-reconciliation state                                                            | exists; not exercised in this phase       |
| `TAX_REVIEW_SUMMARY`                              | READ / EXPLAIN                                          | tax evaluations and their review reasons                                             | works, tested for safety                  |
| `PAYROLL_REVIEW_SUMMARY`                          | READ / EXPLAIN                                          | payroll run state                                                                    | exists; outside MVP navigation            |
| `ANOMALY_ANALYSIS`                                | READ / EXPLAIN                                          | **deterministic** findings computed by the backend                                   | works (deterministic, no model judgement) |
| `TRANSACTION_EXPLANATION`                         | READ / EXPLAIN                                          | one journal/document's own posting                                                   | exists                                    |
| AI-proposed actions (`/ai-actions`)               | PREPARE ACTION → human approval → deterministic service | allow-listed action registry; the human is the actor                                 | exists in the API; **no desktop surface** |
| Anything that writes to the ledger from the model | —                                                       | —                                                                                    | **does not exist and must not**           |

## Not available

- **No desktop AI screen.** `AI Accountant` is a reserved navigation entry
  marked `available: false`; there is no chat page, no renderer code and no IPC
  channel for AI. Every capability above is reachable only through the API.
- **No AI provider adapter.** The repository contains no production provider
  implementation; `createApp` is called without AI options and `AI_ENABLED` is
  `false`, so a live model has never been called. The only implementation is a
  deterministic test fake.
- **No forecasting, credit scoring, fraud judgement or tax determination.**
