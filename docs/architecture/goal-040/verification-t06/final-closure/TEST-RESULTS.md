# T06 final integrated gate — acceptance results

| ID | Result | Reason |
| --- | --- | --- |
| T06-01 | FAIL | Server typecheck FAIL (TS2550 `.at`); SDK apply NOT_RUN; runtime image ≠ product tip; T06 picker actions absent on live API |
| T06-02 | NOT_RUN | Blocked: no matching server runtime / no SDK field apply |
| T06-03 | NOT_RUN | Blocked: no matching server runtime |
| T06-04 | NOT_RUN | Blocked: no matching server runtime (picker page absent) |
| T06-05 | NOT_RUN | Blocked: no matching server runtime |
| T06-06 | NOT_RUN | Blocked: no matching server runtime / draft form bundle not applied |
| T06-07 | NOT_RUN | Blocked: transition-preview action absent |
| T06-08 | NOT_RUN | Blocked: priceSourceKind metadata not applied |
| T06-09 | NOT_RUN | Blocked: no matching server runtime |
| T06-10 | NOT_RUN | Blocked: no matching server runtime |
| T06-11 | NOT_RUN | Blocked: no matching server runtime (unit tests alone are not provider proof) |
| T06-12 | NOT_RUN | Blocked: no matching server runtime / no live two-writer proof |
| T06-13 | NOT_RUN | Blocked: no matching server runtime for UI→HTTP→DB→seal |
| T06-14 | NOT_RUN | Blocked: T06 UI surfaces not on matching runtime |
| T06-15 | NOT_RUN | Baseline digests captured only (`preservation-before.json`); after/cleanup not executed because fixtures/runtime gate did not run |

**Totals: 0 PASS / 1 FAIL / 14 NOT_RUN**

Focused unit/integration tests that *did* execute are recorded in `FOCUSED-TESTS.md` and are **not** used as proxy PASS for T06-02…T06-15.
