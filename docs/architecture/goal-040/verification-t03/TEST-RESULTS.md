# T03 — Test results

## Targeted source tests (preflight)
| Suite | Result |
|---|---|
| Vitest `document-discount-and-payable.test.ts` | 21/21 PASS (includes 53273 vector) |
| Jest `quotation-draft-totals.util.spec.ts` | 14/14 PASS (Hamilton forge refuse + 53273) |
| Jest `quotation-pdf.service.spec.ts` | 5/5 PASS |
| `tsgo` twenty-server | PASS |

## Runtime acceptance — `verify-t03-financial-pdf-runtime.cjs`
**18/18 PASS** (see `t03-results.json`, `harness-run.log`).

| ID | Result | Proof |
|---|---|---|
| T03-01 | PASS | Planned+persisted total `53273.000000` |
| T03-02 | PASS | No line/doc discount save |
| T03-03 | PASS | Line % + fixed discounts |
| T03-04 | PASS | Document % discount |
| T03-05 | PASS | Combined line+doc → 53273 |
| T03-06 | PASS | Tax 90000 / duty 30000 independent |
| T03-07 | PASS | UNKNOWN + RATE_MISMATCH refused; zero-tax plan 25000 |
| T03-08 | PASS | Rounding `-0.750000` → payable 53273 |
| T03-09 | PASS | Seal micros `53273000000` + independent hash |
| T03-10 | PASS | Currency IRR-only + inconsistent totals refused |
| T03-11 | PASS | Real `%PDF-` bytes (~15KB) from issued revision |
| T03-12 | PASS | FontFile + Vazirmatn + Identity-H + ToUnicode |
| T03-13 | PASS | Seal total micros + PDF amount hint `53273` |
| T03-14 | PASS | Customer-view HTML payable parity |
| T03-15 | PASS | Seal hash unchanged after live person/catalog/price mutation |
| T03-16 | PASS | Tampered hash → REVISION_MISMATCH; missing id refused |
| T03-17 | PASS | Limited actor denied; bad token 404 |
| T03-18 | PASS | UI history + hash + PDF download |

Attempt-1 (14/18) preserved as `harness-run-attempt1.log` / `t03-results-attempt1.json` (harness assertion false-negatives only; no product rebuild).
