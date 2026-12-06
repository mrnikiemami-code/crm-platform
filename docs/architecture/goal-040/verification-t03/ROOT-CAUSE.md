# T03 — Root cause / scope

## Problem
Goal 040 T03 required proven financial integrity (canonical Money Domain + Nest verification) and historical PDF/customer-view rendering from sealed revisions, including the independent **53,273 IRR** vector and embedded Persian font attestation on Dev.

## Cause / residual before this task
- Money Domain and sealed PDF path already existed after prior goals; Nest draft-totals verified line discounts and tax but trusted client Hamilton **shares** as long as they summed.
- Issued PDF required a live Person/Company read before seal load, so historical identity could fail when the live customer row was unreadable even though `customerSnapshot` was sealed.
- P12 embedded-font attestation on a Dev-generated PDF was still NOT_RUN (source packaging already present in image).

## Fix (this tip)
1. Nest `evaluateQuotationDraftTotals` recomputes document-discount total + Hamilton shares from declared kind/input and refuses forged shares.
2. PDF service uses `tryResolveCustomerName`; sealed ISSUED path prefers `customerSnapshot` when live customer is gone; draft path still requires live customer ACL.
3. Locked 53273 IRR vector in Money Domain + Nest draft-totals tests; runtime harness `verify-t03-financial-pdf-runtime.cjs` executes gates T03-01…18 against Fast Dev.

No second financial engine. No new PDF engine. No Intranet / live Asan / T04.
