# Accounting navigation repair — deployment report

Architect commit `5991540face` (fast-forwarded onto `ffb0885bf2d`; no concurrent local changes). Quotation **0.1.137** installed in the owner workspace `afc7afb6-…` on http://localhost:3001. Status: **STOP_FOR_OWNER_NAVIGATION_RETEST**.

## What was removed

Only the three generic OBJECT navigation entries in the «حسابداری» folder:

| Entry | Navigation universal identifier | Target object |
|---|---|---|
| اتصال‌های حسابداری | `8089e8d5-80fc-4484-b5b9-bfa4698ad731` | `accountingConnection` |
| نگاشت کالاها | `58a8d163-22ca-486d-8f73-81859f9bf723` | `accountingItemLink` |
| نگاشت اشخاص | `4457a95d-3a21-4dcf-9016-2aefec503831` | `accountingPartyLink` |

«پیش‌نیازهای حسابداری», «تنظیمات حسابداری» and «عملیات همگام‌سازی حسابداری» remain. The other two workspaces on this server (0.1.84, 0.1.90) never had these entries.

## Metadata plan and removal

1. The `apply --no-delete` plan reported "No changes" (`logs/sdk-plan-0.1.137-no-delete.log`), which means `--no-delete` alone would have kept the stale entries.
2. The read-only plan with deletion inference listed exactly these three navigation items: "Plan: 0 to add, 0 to change, 3 to destroy" (`logs/sdk-plan-0.1.137-with-delete-inference.log`). No object, field, view or record was listed.
3. The three were removed with the supported metadata mutation `deleteManyNavigationMenuItems` by their row ids (`logs/targeted-navigation-removal.log`). This runs a validated workspace migration for those ids only. No destructive SDK apply was run.
4. `apply --no-delete` then installed 0.1.137 (manifest "No changes", 52 files; `logs/sdk-apply-0.1.137-no-delete.log`).
5. The deletion-inference plan now reports "No changes" (`logs/sdk-plan-0.1.137-after.log`), so no stale or duplicate entry remains and a fresh install from this manifest will not create them.

No server source changed, so there was no server build. There was no Docker rebuild, database reset, new branch or port.

## Preservation

Before and after (`snapshot-before.json`, `snapshot-after.json`, `snapshot-after-smoke.json`, from `scripts/nav-repair-snapshot.sql`):

- **Unchanged:** objects 63, fields 1,407, views 132, view fields 1,481, page layouts 118, accounting connections 24, sync operations 64, item links 453, party links 122 and quotations 371 (all identical digests); quotation sequence 85; application variables.
- **Expected changes:** navigation went from 33 to 30 rows, and the installed version from 0.1.136 to 0.1.137.

## Mock smoke (`scripts/verify-nav-repair-smoke.cjs`, `nav-repair-smoke-latest.json`)

| Check | Result |
|---|---|
| NAV-01 | an isolated Mock fixture connection was created, edited, tested and listed |
| NAV-02 | the items and customers pages read the fixture (1 item, 1 customer) |
| NAV-03 | generic link update → `ACCOUNTING_LINK_WRITE_FORBIDDEN`, link delete → `ACCOUNTING_LINK_REMOVAL_FORBIDDEN`, connection update → `ACCOUNTING_CONNECTION_WRITE_FORBIDDEN`; the link was unchanged |
| NAV-04 | the menu has none of the three entries; the remaining two pages are present (`nav-repair-accounting-menu.png`) |
| NAV-05 | «تنظیمات حسابداری» opens from the menu; the connections, items and customers sections render (`nav-repair-accounting-settings.png`) |

The fixture connection, its snapshot and Mock state were removed (0 left).

The first three smoke runs are kept in `logs/smoke-run-1..3.log`. Their failures were in the script itself, not the product: a cleanup quoting bug, the Playwright browser channel, and the rail selector or collapsed folder. No real Asan request was made.

This repair does not close the open T18 items (P09/T07 focused check, P07 rotation authorized by the owner but not yet executed, A18 run with server-wide status filter deferred to R07, A20 deferred to R07). T19/T20 are not started.
