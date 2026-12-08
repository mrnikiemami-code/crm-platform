# Focused tests executed (T06 preflight)

## twenty-server (Jest)

| Batch | Suites | Tests | Result | Log |
| --- | --- | --- | --- | --- |
| T06 core services | 6 | 98 | PASS | `focused-t06-server.log` |
| T06 hooks/controller/T05 guards | 6 | 50 | PASS | `focused-t06-hooks.log` |
| quotation module pattern run | 51 passed / 3 skipped | 575 passed / 9 skipped | PASS | `focused-allowlist-parse.log` |

Note: the pattern run re-executed overlapping suites; totals are not de-duplicated across batches. No required suite reported FAIL.

## twenty-apps/internal/quotation (Vitest)

| Files | Tests | Result | Log |
| --- | --- | --- | --- |
| 6 (draft, preview, price presentation, membership API, catalog-picker service, draft-edit) | 46 | PASS | `focused-quotation-app.log` |

## Skipped

- 9 tests skipped inside the broad server pattern run (pre-existing skips; see Jest summary in log).
- R01 native scrollbar thumb-drag owner check: not re-executed here (owner-accepted residual; gate allows separate owner note).
