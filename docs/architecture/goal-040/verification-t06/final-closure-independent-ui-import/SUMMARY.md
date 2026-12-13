# CRM-G040-T06-FINAL-EXECUTION-ONLY

- Run: `T06A-1797174546372`
- Docs HEAD: `eafd6bd74278d973ede3d0e9a4150633d34687a1`
- Source correction: `83173e1e3084e126e602b7aca2db1ad3c414b78c`
- Image: `twenty-dev/crm129:1c6346fb7343d8ad154f70406e80f6c91628e97c`
- Preview: http://glorious-aqua-whale.localhost:3001

| Gate | Status |
| --- | --- |
| T06-01 | PASS |
| T06-02 | PASS |
| T06-03 | PASS |
| T06-04 | BLOCKED_EVIDENCE |
| T06-05 | PASS |
| T06-06 | BLOCKED_EVIDENCE |
| T06-07 | PASS |
| T06-08 | PASS |
| T06-09 | PASS |
| T06-10 | PASS |
| T06-11 | PASS |
| T06-12 | BLOCKED_EVIDENCE |
| T06-13 | BLOCKED_EVIDENCE |
| T06-14 | BLOCKED_EVIDENCE |
| T06-15 | FAIL |

Counts: 9 PASS / 1 FAIL / 5 BLOCKED_EVIDENCE / 0 NOT_RUN

## Non-PASS gates
### T06-04 — BLOCKED_EVIDENCE
- `ui-wheel-100-200`: BLOCKED_EVIDENCE — UI unreachable

### T06-06 — BLOCKED_EVIDENCE
- `ui-transition-path`: BLOCKED_EVIDENCE — Expected values to be strictly equal:
+ actual - expected

+ '98288a8b-5faa-4c3d-8009-006fcddb4dec'
- ''

- `mapped-unavailable-stale-review`: BLOCKED_EVIDENCE

### T06-12 — BLOCKED_EVIDENCE
- `original-full-matrix-review`: BLOCKED_EVIDENCE

### T06-13 — BLOCKED_EVIDENCE
- `ui-draft-to-seal`: BLOCKED_EVIDENCE — UI unreachable
- `full-financial-vector-review`: BLOCKED_EVIDENCE

### T06-14 — BLOCKED_EVIDENCE
- `rtl-widths`: BLOCKED_EVIDENCE — UI unreachable

### T06-15 — FAIL
- `same-build-pdf-byte-stability`: FAIL

T06-10 not re-executed. Prior evidence immutable. Isolated draft-ui-regression logged separately.

ACCEPTANCE: FAIL.

STOP_FOR_ARCHITECT_REVIEW — T07 not started.
