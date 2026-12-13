# CRM-G040-T06-UI-PROVIDER-FINAL-CLOSURE

- Run: `T06U-1797152198292`
- Docs HEAD: `46432bb4f62a69e097d36ac682db6003c5ac0ed9`
- Product overlay: `3301754de010653dcb46ce10085ff4e1f2437c06`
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
- `provider-sql-limit-named-list`: BLOCKED_EVIDENCE — Named-list SQL capture truncated at track_activity_query_size=1024 mid-ORDER BY; LIMIT presence not provable from live text. Base-mode LIMIT $3 proven. Dist still uses take(pageSize+1). Not classified as product FAIL without untruncated SQL.
- `ui-wheel-100-200`: BLOCKED_EVIDENCE — UI unreachable

### T06-06 — BLOCKED_EVIDENCE
- `ui-transition-cancel-confirm`: BLOCKED_EVIDENCE — locator.waitFor: Timeout 45000ms exceeded.
Call log:
  - waiting for locator('.qd-form').filter({ visible: true }).getByLabel('فهرست قیمت', { exact: true }) to be visible

- `full-base-wholesale-rep-base`: BLOCKED_EVIDENCE — UI unreachable — not relabeled from HTTP

### T06-12 — BLOCKED_EVIDENCE
- `import-both-orders`: BLOCKED_EVIDENCE — Import competing matrix not executed in this run without inventing product hooks

### T06-13 — BLOCKED_EVIDENCE
- `ui-to-http-db-seal`: BLOCKED_EVIDENCE — UI unreachable — prior HTTP/PDF not claimed as UI PASS

### T06-14 — BLOCKED_EVIDENCE
- `rtl-widths-populated-controls`: BLOCKED_EVIDENCE — UI unreachable

### T06-15 — FAIL
- `historical-pdf-before-after`: FAIL — Accessible generate-pdf byte hashes changed for 11 seals while revision snapshotHash IDs unchanged (renderer non-determinism or mutable render inputs). Seal identity preserved; PDF byte stability FAIL per contract.

T06-10 not re-executed (architect-accepted). Prior evidence dirs immutable.
Named-list SQL: live capture truncated by track_activity_query_size; not asserted as product FAIL.
UI: canonical /object/quotation/{id} opened and .qd-form visible; draft-ui.cjs getByLabel(فهرست قیمت) timed out — UI path stopped without guessing.

ACCEPTANCE: FAIL.

STOP_FOR_ARCHITECT_REVIEW — T07 not started.
