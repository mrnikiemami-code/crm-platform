# T13/T14 verification — quotation export to Mock

Branch `feat/crm129-g040-fast-dev`, baseline `2d400ff0b4c`, quotation app 0.1.133, preview http://localhost:3001.
Evidence: `t14-acceptance-latest.json` and the `t14-*.png` screenshots in this folder; harness `packages/twenty-apps/internal/quotation/scripts/verify-t14-acceptance.cjs`.

## T13 — sealed payload, amount reconciliation, reviewed fingerprint

- The document preview carries exact totals (total, tax, discount) and an `AMOUNT_RECONCILED` check: every vendor row and the payable sum must equal the sealed revision; otherwise the document is withheld (`ASAN_DOCUMENT_TOTAL_MISMATCH`).
- Preview returns an opaque `expectedFingerprint` only; the claim snapshot stays inside the worker.
- Execute requires the reviewed fingerprint. Missing, malformed or stale fingerprints are refused before any claim or vendor call (Nest dispatch and worker both enforce it).

## T14 — issue and send to Mock

- Single and bulk send open one review dialog: per-document lines, totals, reconciliation and blocking reasons; only approved, ready documents are sent.
- The result shows the document number; the queue, sent tab and operation history show number and status. A document with an accounting acknowledgement but uncertain outcome is shown as "needs review in accounting" and is not resendable.
- Defect fixed during verification: the record API echoes unset text fields as `''`, so the claim receipt check rejected a persisted claim and left it `IN_FLIGHT` with no vendor call. The receipt check now treats `''` as unset; the unit fixture mirrors the live API.

## Results

| Check | Result |
| --- | --- |
| R04 matching filter (default matched scope, no search under two characters, search scope) | PASS |
| Browser single send: review, confirm, document 500 | PASS |
| Browser bulk send: 2 reviewed, 1 ready, 1 blocked (customer without identifier); document 501 | PASS |
| Ledger `SUCCEEDED` for both, Mock counter 500 → 502, blocked document untouched | PASS |
| Refusals without writes: missing/stale fingerprint, draft, unauthorized role, unknown connection, resend | PASS |
| Owner data digests and quotation sequence (85) unchanged; fixtures removed | PASS |

Focused tests: quotation app Vitest 1026 passed; Nest dispatch spec 21 passed; app, server and front typechecks clean. No live Asan calls. T15 not started.
