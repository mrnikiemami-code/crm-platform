# CRM-G040-T06-CURSOR-FINAL-EVIDENCE-CLOSURE

- Run: `T06G-1797084003473`
- Docs HEAD: `c16c6f46c582457990b38dbd4eb93103b72addb9`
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
| T06-07 | PASS |
| T06-08 | PASS |
| T06-09 | PASS |
| T06-10 | FAIL |
| T06-11 | PASS |
| T06-12 | BLOCKED_EVIDENCE |
| T06-13 | BLOCKED_EVIDENCE |
| T06-06 | BLOCKED_EVIDENCE |
| T06-14 | PASS |
| T06-15 | BLOCKED_EVIDENCE |

Counts: 9 PASS / 1 FAIL / 5 BLOCKED_EVIDENCE / 0 NOT_RUN

## Non-PASS gates
### T06-04 — BLOCKED_EVIDENCE
- `ui-wheel-scrollbar`: BLOCKED_EVIDENCE — Owner thumb-drag remains separately pending per original contract; wheel/bridge not actuated with populated picker in this run

### T06-10 — FAIL
- `stale-list-blocks-seal-preserves-version`: FAIL

### T06-12 — BLOCKED_EVIDENCE
- `full-matrix-both-orders`: BLOCKED_EVIDENCE — One controlled lock-barrier case executed; remaining matrix rows not completed in this single run without inventing product hooks

### T06-13 — BLOCKED_EVIDENCE
- `ui-to-seal-and-prior-pdf`: BLOCKED_EVIDENCE — HTTP→DB vectors evidenced; UI render chain and prior PDF bytes not re-captured in this gap run (historical seal hashes recorded separately)

### T06-06 — BLOCKED_EVIDENCE
- `ui-transition-cancel-confirm`: BLOCKED_EVIDENCE — Draft form may lack populated catalog lines for transition preview in this session
- `full-base-wholesale-rep-base-mapped`: BLOCKED_EVIDENCE — Partial UI evidence only; full multi-step path with DB readback after each confirm not completed

### T06-15 — BLOCKED_EVIDENCE
- `historical-pdf-bytes`: BLOCKED_EVIDENCE — Seal snapshotHash digests captured; rendered PDF bytes not re-fetched in this gap run

Prior evidence `final-closure-recheck/` preserved. Owner thumb-drag remains separately pending.

ACCEPTANCE: FAIL (not full technical acceptance).

STOP_FOR_ARCHITECT_REVIEW — T07 not started.
