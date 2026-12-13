# CRM-G040-T06-INDEPENDENT-CONTINUATION

- Required HEAD: `eafd6bd74278d973ede3d0e9a4150633d34687a1`
- Instruction: `CURSOR-INDEPENDENT-CONTINUATION.md`
- Prior PDF FAIL retained (`final-closure-execution-20261213/STOP-PDF-NONDETERMINISM.json`)
- Preview kept: http://glorious-aqua-whale.localhost:3001
- No readiness rerun, no IRR-DEFAULT reassignment, no Docker rebuild, no SDK apply, no runner product edits

## Sequence

| Step | Result | Exit |
| --- | --- | --- |
| `diagnose-pdf-history.cjs before` | targets 7; exact 4; unavailable 1. Evidence: `../final-closure-pdf-diagnostics-before/` | 1 (expected non-exact) |
| Unavailable `bc25a14d-…` | generate-pdf → HTTP 201 + code `UNEXPECTED`. No printable exception class/location in docker logs. Safe note: `unavailable-exception-safe.json` | — |
| `verify-ui-import-independent.cjs` | New dir `../final-closure-independent-ui-import/`. PDF gate recorded FAIL (prior retained). Import owned both-orders **PASS**. UI paths **BLOCKED_EVIDENCE** (price-list select expected `''`, got default list id after IRR-DEFAULT). | 1 |
| Expanded `verify-sealed-pdf-stability.ts` spike | **FAIL** — `Render history must not alter bytes` (reverse-order variant hashes diverge). Log: `logs/verify-sealed-pdf-stability.log` | 1 |
| Fast backend refresh + `diagnose … after` | **NOT EXECUTED** — gated on spike PASS | — |

## UI/import independent matrix (from harness SUMMARY)

Counts reported by harness: 9 PASS / 1 FAIL / 5 BLOCKED_EVIDENCE / 0 NOT_RUN

- T06-12 owned-import-both-orders: PASS (priced + nonpriced mock vs native deactivation)
- T06-15 same-build PDF: FAIL retained (not used as UI/import gate)
- T06-04/06/13/14 UI: BLOCKED_EVIDENCE (select baseline empty vs preselected `98288a8b-…`)
- Full-matrix concurrency / mapped-stale / full financial vector: explicitly BLOCKED for architect review

## Constraints honored

PDF failure did not prevent UI/import harness execution. No acceptance claim. T07 not started.

**STOP_FOR_ARCHITECT_REVIEW**
