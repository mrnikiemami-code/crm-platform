# CRM-G040-T06-TARGETED-RECHECK

- Run: `T06R-1797089813928`
- Docs HEAD: `e92607c00afb72e1e81e65c7de462f7fc52fbbdb`
- Product overlay: `3301754de010653dcb46ce10085ff4e1f2437c06`
- Image: `twenty-dev/crm129:1c6346fb7343d8ad154f70406e80f6c91628e97c`
- Preview: http://glorious-aqua-whale.localhost:3001

| Gate | Status |
| --- | --- |
| T06-01 | PASS |
| T06-02 | PASS |
| T06-03 | PASS |
| T06-04 | BLOCKED_EVIDENCE |
| T06-05 | BLOCKED_EVIDENCE |
| T06-06 | BLOCKED_EVIDENCE |
| T06-07 | PASS |
| T06-08 | PASS |
| T06-09 | PASS |
| T06-10 | PASS |
| T06-11 | PASS |
| T06-12 | BLOCKED_EVIDENCE |
| T06-13 | PASS |
| T06-14 | BLOCKED_EVIDENCE |
| T06-15 | PASS |

Counts: 10 PASS / 0 FAIL / 5 BLOCKED_EVIDENCE / 0 NOT_RUN

## Non-PASS gates
### T06-04 — BLOCKED_EVIDENCE
- `provider-sql-limit`: BLOCKED_EVIDENCE — Live LIMIT text not captured from pg_stat_activity; dist take(pageSize) recorded; response cap alone not accepted as PASS
- `ui-wheel-scrollbar`: BLOCKED_EVIDENCE — Wheel/scroll did not demonstrably load next page; owner thumb-drag remains separate

### T06-05 — BLOCKED_EVIDENCE
- `field-row-workspace-hidden-overlap`: BLOCKED_EVIDENCE — Prior generic limited-actor denial reused; dedicated overlap vectors not newly executed this run

### T06-06 — BLOCKED_EVIDENCE
- `ui-transition-cancel-confirm`: BLOCKED_EVIDENCE — Draft form select not found after ویرایش پیش‌نویس
- `full-base-wholesale-rep-base-mapped`: BLOCKED_EVIDENCE — Full multi-step confirm path incomplete

### T06-12 — BLOCKED_EVIDENCE
- `full-matrix-both-orders`: BLOCKED_EVIDENCE — Extended lock rows added; soft-delete/restore and import both-order pairs not fully covered without product hooks

### T06-14 — BLOCKED_EVIDENCE
- `rtl-widths-explicit-controls`: BLOCKED_EVIDENCE — Draft editor controls not reachable (ویرایش پیش‌نویس button count=0); width RTL/LTR smoke captured on record page only — not claimed as full T06-14 PASS

T06-10 corrected stale LIST probe: PASS (architect helper verifyStaleListIssue). Prior evidence dirs preserved immutable.

ACCEPTANCE: FAIL.

STOP_FOR_ARCHITECT_REVIEW — T07 not started.
