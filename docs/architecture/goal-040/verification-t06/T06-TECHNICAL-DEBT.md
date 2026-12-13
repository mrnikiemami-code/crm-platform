# T06 Technical Debt (non-blocking residuals)

Recorded at T06 development closure after HEAD `0259ca7d006` + evidence commit (this directory). These items do **not** overturn accepted raw PASS subcriteria. They remain for architect/owner disposition before claiming full production certification or starting T07.

## UI / browser

1. **360px RTL form open** — 1440/480 screenshots captured; form open at 360px timed out in aggregate harness. Metrics not fully committed. Needs a narrow residual check, not a full fixture rebuild.
2. **Mapped suggestion auto-apply proof** — raw UI recorded `mapped: 0` (no mapped suggestion present in that fixture). Auto-apply refusal not demonstrated on a live mapped candidate in the accepted transition run.
3. **Unavailable / stale transition confirmation** — not established in the accepted UI cancel/transition evidence set.
4. **Same-UI draft issuance (draft→seal in one browser session)** — not completed after successful price-list transitions; separate from API/DB issuance proofs already accepted under T06-10.
5. **Filtered picker second-page UI** — unfiltered wheel 100→200 with cursor continuity accepted; filtered search second-page UI response set incomplete.

## Concurrency

6. **Original full T06-12 concurrency matrix review** — four owned mock import races (priced/nonpriced, both orders) accepted. Soft-delete/restore vs issue, base-price vs issue, and other original matrix rows remain partial / require architect comparison of prior lock evidence — not waived by import PASS alone.

## Financial vector completeness

7. **Full UI→HTTP→DB→seal financial vector in one session** — independent money proofs and prior seal preservation exist; a single continuous UI issuance path covering all vectors was not closed in the cancel-recheck harness after transitions.

## Process / tooling

8. **Harness aggregate `uiOk` false-negative** — aggregate SUMMARY marked T06-06/04/14 BLOCKED while raw `T06-06-14-ui.json` already held accepted transition/cancel/amount evidence. Future harnesses must not let a later width timeout discard earlier raw PASS rows.
9. **Price-list code immutability policy** — owner-approved one-time `IRR-DEFAULT` assignment; broader “edit code after first assignment” product policy tracked separately (not a T06 acceptance gap).
10. **Quotation app Vitest suite breadth** — focused accounting-catalog-bulk-transfer corrected and PASS; full-suite noise previously masked by stale Persian literal only.

## Explicitly closed (not debt)

- Historical PDF same-build nondeterminism (zlib async xref reorder) — fixed via scoped synchronous compression; `diagnose-pdf-full` **36/36 exact** including former `UNEXPECTED` revision `bc25a14d-…`.
- Server typecheck TS7006 on compression util — annotated; canonical nx tsgo PASS.
- Owner IRR-DEFAULT assignment, readiness 11/11, SQL LIMIT captures, T06-10 issuance matrix, four import races, seven-table preservation — accepted, do not reopen.
