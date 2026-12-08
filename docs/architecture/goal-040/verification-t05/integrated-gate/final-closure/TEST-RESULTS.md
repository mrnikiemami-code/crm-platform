# T05 targeted final closure — F01–F08

| ID | Result | Notes |
| --- | --- | --- |
| F01 | PASS | Panel `[data-testid=price-list-members-panel]` at 1440/480/360; panel+host scrollWidth≤clientWidth; no outside-viewport |
| F02 | PASS | Native GraphQL create → rename → reopen coded USD list |
| F03 | PASS | Candidate picker search/pager/select; member editor add+edit; DB readback |
| F04 | PASS | Panel ۱۲٫۳۴۵۶۷۸ USD + Jalali ۱۴۰۵; independent host date clear (to then from) |
| F05 | PASS | Wrong-list + stale-delete STALE; inactive currency; upsert/restore/inverse/app/limited refusals |
| F06 | PASS | Disjoint cross-list concurrent OK; native vs member overlap one winner; direct overlap rollback |
| F07 | PASS | Confirm cancel keeps rows; recorded 21 fixture IDs active=0; this-run fixtures active=0 |
| F08 | PASS | Original SHA maps unchanged vs resume baseline; seals 36/36; legacy defaults intact |

**8 PASS / 0 FAIL / 0 NOT_RUN**
