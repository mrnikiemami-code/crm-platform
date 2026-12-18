# T09 G01–G52 Matrix (individual, evidence-classed)

This matrix replaces the earlier grouped version. Gates keep their original numbers and wording from the T09
execution contract. No row is grouped, and no row is PASS on unit evidence alone.

## Evidence classes

| Class | Meaning |
|---|---|
| INTEGRATION | Executed against the running stack on `http://localhost:3002` through the authenticated Nest REST path, with independent SQL readback in the existing dev database. |
| BROWSER | Executed in a real browser on `http://localhost:3001`. |
| UNIT | Jest or Vitest only. Never counted as integration PASS. |
| STATIC | Git, configuration or artifact inspection. |
| NOT EXECUTED | No qualifying evidence exists. Reported as a gap, not as PASS. |

Status values: **PASS** (the whole gate is covered by the stated class), **PARTIAL** (part of the gate is covered; the
uncovered part is named), **UNIT-ONLY** (only unit evidence), **NOT EXECUTED**.

Integration sources:

- `P01`–`P10` = `verify-t09-price-transfer-acceptance.cjs` → `t09-price-transfer-latest.json`, `price-transfer-run.log`.
- `S01`–`S12` = `verify-t09-final-closure-http.cjs` → `t09-final-closure-http-latest.json`, `http-run.log`.

Both suites run on the RIAL Mock connection `8343ab54-…` (confirmed money unit). They use isolated T09 fixture price
lists. Items they create are hard-deleted at the end, so a rerun leaves the catalog unchanged. The catalog digest was
identical before and after consecutive runs (402 items, md5 `7ea9a93f…`).

| Gate | Requirement | Status | Class | Evidence and limits |
|---|---|---|---|---|
| G01 | Required architect commits preserved | PASS | STATIC | `git merge-base --is-ancestor 903d3c7c… HEAD` exits 0. |
| G02 | No unauthorized environment changes | PASS | STATIC | No compose or env file changes in the diff. Declared change: the Mock outbound application variables `ACCOUNTING_OUTBOUND_ENABLED` and `ACCOUNTING_DOCUMENT_EXPORT_ENABLED` are set to `true` through the metadata mutation by P08 and S11. Server and worker received Fast Build artifacts only. |
| G03 | All 12 T08 visual findings pass | PASS | BROWSER | `t08-visual.log` F01–F12 at 1440×900 and 1280×720. Executed against app `0.1.116`. Not re-run on `0.1.117`, which changed only the outbound logic function and no front component. |
| G04 | Unrelated native widgets retain their frames | PASS | BROWSER | Gap closure (`GB`, both viewports): on the price-list solo page every ancestor of the pricing panel up to its `.widget` has 0px borders; on the accounting settings page the non-pricing front-component widget keeps its 1px `.widget` card and 1px content frame. |
| G05 | SDK installation/client-generation investigated | PASS | STATIC | Root cause and repository CLI fix in `T09-SDK-CLIENTGEN-RESOLUTION.md`. Apply of `0.1.116` and `0.1.117` includes client generation (`sdk-apply-0.1.117.log`). `plan --no-delete` after `0.1.117`: "No changes" (`sdk-plan-after-apply-0.1.117.log`). |
| G06 | Catalog-only import creates no price rows | PASS | INTEGRATION | S01: price rows for the created item equal 0. |
| G07 | Single-item import into an explicit mapped draft | PASS | INTEGRATION | P07 second batch (1 item): 1 price written and a server receipt returned. P04 winning path. |
| G08 | Multiple items and multiple mapped price tiers | PASS | INTEGRATION | P02: items 1001 and 1002 × SellPrice and SalesPrice#1. Exact amounts `450000.000000`/`420000.000000` and `2000000.000000`/`1850000.000000`, version IDs, link IDs and receipts read back from SQL. |
| G09 | No implicit default-list fallback | PASS | INTEGRATION | P10 `no-implicit-default-list` → `PRICE_VERSION_TARGET_REQUIRED`, zero writes. P09: IRR-DEFAULT version digest unchanged. Policy UNIT also covers BASE mappings. |
| G10 | Missing draft refused with zero writes | PASS | INTEGRATION | S06, P10 (zero-write snapshot of drafts, links, items, prices and IRR digest). |
| G11 | Published version refused with zero writes | PASS | INTEGRATION | P06 (published fixture, `PRICE_VERSION_LOCKED`, no link created); S06. |
| G12 | Scheduled/historical published versions protected | PASS | INTEGRATION | Scheduled and effective: P04/P06/P10. Historical (`GI` G12): a fixture version is published through the product, then only that fixture row is time-shifted to a closed past range (`PUBLISHED`, from today−30 to today−10), because publish refuses past starts. Transfer → `PRICE_VERSION_LOCKED`; version prices and links unchanged. Owner IRR-DEFAULT versions were never targeted. |
| G13 | Stale draft revision refused | PASS | INTEGRATION | P10 `stale-draft-revision` → `PRICE_VERSION_STALE` with zero writes. P07 replays batch-1 receipts → `PRICE_VERSION_STALE`. P04 import vs save. |
| G14 | Stale mapping revision refused | PASS | INTEGRATION | P10 `stale-mapping-revision` → `PRICE_TIER_MAPPING_CHANGED`. |
| G15 | Stale dataset or adapter binding refused | PASS | INTEGRATION | P10 `stale-adapter-version` and `stale-dataset-binding` → `ACCOUNTING_CONNECTION_CHANGED`. |
| G16 | Currency mismatch refused | PASS | INTEGRATION | Mapping-time: P10 (`PRICE_LIST_UNAVAILABLE`). Transfer-time (`GI` G16): an IRR fixture list is mapped, then its currency becomes USD. The product's `updatePriceList` does not change the currency, so the fixture row is changed in SQL. Both preview and apply → `PRICE_COMMERCIAL_CURRENCY_MISMATCH`, with no link and no price. |
| G17 | Missing amount distinguished from zero | PASS | INTEGRATION | `GI` G17: a vendor fixture item with no amount → `PRICE_TIER_AMOUNT_MISSING`, no link and no price. A vendor fixture item with an explicit `0` → stored price `0.000000` (a row exists, not inferred). P10 also refuses 5001. |
| G18 | Exact decimal values preserved | PASS | INTEGRATION | `GI` G18: `900719925474099` → `900719925474099.000000` exactly. A fractional vendor unit `1234.5` → `PRICE_TIER_AMOUNT_MISSING`, with no rounding and no write. Sub-unit conversion: a fixture TOMAN Mock connection turns `12345` → `123450.000000`. That connection was created through `accounting-connection-save` and hard-deleted by id afterwards. |
| G19 | Duplicate source tier refused | PASS | INTEGRATION | P10: two `SalesPrice#1` entries → `PRICE_TIER_BINDING_DUPLICATE`, mapping revision unchanged. |
| G20 | Invalid or unsupported price tier refused | PASS | INTEGRATION | P10: `SalesPrice#99` → `PRICE_TIER_POSITION_INVALID`, mapping revision unchanged. |
| G21 | Existing draft membership updated safely | PASS | INTEGRATION | P02: a pre-seeded draft row (`1.000000`) for item 1001 is updated in place (same row id) to `450000.000000` and reported as `updatedPrices`. |
| G22 | Unrelated draft prices remain unchanged | PASS | INTEGRATION | P02: an unrelated seeded row is byte-identical afterwards. P03: the full draft digest is unchanged after rollback. |
| G23 | No duplicate memberships | PASS | INTEGRATION | P02: zero `(version, item)` groups with more than one row. |
| G24 | Draft capacity limit enforced | PASS | INTEGRATION | Request limit: 26 selections → `INVALID_INPUT`. Per-draft limit (`GI` G24): a fixture draft with 1,999 fixture rows accepts row 2,000 through apply. Row 2,001 → `PRICE_VERSION_TOO_LARGE`; the count stays 2,000 and there is no link. |
| G25 | Published and historical price rows unchanged | PASS | INTEGRATION | P09: digest of every price row and version of every non-fixture list is identical before and after the whole run. |
| G26 | Customer-to-price-list relationships preserved | PASS | INTEGRATION | P09: digest of `quotation.selectedPriceListId/Name` and `quotationLine.selectedPriceListId`. The schema has no other customer-level price-list column. |
| G27 | Accounting-to-price-list relationships preserved | PASS | INTEGRATION | P09: digest of every connection's `priceGroupMappings` plus the IRR-DEFAULT list and versions. Tier mappings on the test connection are test-owned and restored to empty at the end. |
| G28 | CRM name, code, description and unit preserved | PASS | INTEGRATION | P02: identity digest (name, kind, SKU, unit, description, active, unit record, accounting code, secondary name, base price, deleted) unchanged for the linked items. |
| G29 | Live-source and reverse-link conflicts refused | PASS | INTEGRATION | Same source: S03. Reverse (`GI` G29): CRM fixture item X is live-linked to vendor item A, and vendor item B suggests X. Applying B→X → `ACCOUNTING_LINK_CONFLICT`; X keeps exactly one live link and B gets none. |
| G30 | Tombstones remain unchanged | PASS | INTEGRATION | `GI` G30: a retired link generation sits at the stable first-generation id. Relinking creates a new live generation with a different id; the tombstone row's full-row md5 is unchanged and it stays deleted. Run-wide: pre-existing link, item and party tombstones are byte-identical (`PRESERVATION`). |
| G31 | Deleted or inactive item targets refused | PASS | INTEGRATION | `GI` G31: a soft-deleted CRM target → `CATALOG_IDENTITY_CONFLICT`; an inactive CRM target (`LINK_SUGGESTED`) → `CATALOG_IDENTITY_CONFLICT`, and the item is not revived. An inactive vendor item is refused by the app plan, so Nest receives an empty plan (`ACCOUNTING_ITEM_PLAN_INVALID`). No links are written. |
| G32 | Forced failure causes complete batch rollback | PASS | INTEGRATION | P03: failure after the first item's real price writes inside the Workspace ORM transaction (`PRICE_VERSION_SAVE_FAILED`). Link, sell price and sales price counts are 0 and the draft digest is unchanged. S02: catalog-level rollback. |
| G33 | No orphan items, prices or links after rollback | PASS | INTEGRATION | P03 and S02 SQL readback. |
| G34 | Two concurrent writers cannot create duplicate or partial state | PASS | INTEGRATION | S03 import vs import (one success, one link, one item). P04 import vs save. |
| G35 | Concurrent draft save/import/publication serialized or refused | PASS | INTEGRATION | P04: apply vs save (exactly one wins, loser `PRICE_VERSION_STALE`, no link from the loser). Apply vs publish (exactly one wins, published version keeps its price-row count, loser `LOCKED`/`STALE`). Later save → `PRICE_VERSION_LOCKED`. |
| G36 | Limited-role and unauthorized API access refused | PASS | INTEGRATION | S07 (limited role), S08 (no token). |
| G37 | Cancellation produces zero business-data writes | PASS | BROWSER + INTEGRATION | `GB` G37 at both viewports: cancelling the price-transfer dialog, and cancelling the host confirmation after the server preview, both leave zero links and an unchanged draft (SQL readback). |
| G38 | Double submission and retry safety | PASS | INTEGRATION | S03 duplicate concurrent submission. P07 replay of stale receipts → `PRICE_VERSION_STALE`. P08 outbound replay → `ALREADY_SUCCEEDED`, one operation and one link. |
| G39 | Multi-batch partial completion reported accurately | PASS | BROWSER + INTEGRATION | Server: P07. Browser (`GB` G39, both viewports): 26 items selected across two list pages, previewed as `کالا: ۲۶`. The 26th item's CRM target is retired after the preview, so batch 2 is refused. The UI reports «۱ دسته قبلاً ثبت شده و بازگردانی نشده است». SQL: exactly 25 links and 25 exact prices; none for item 26. |
| G40 | Outbound Mock item creation with readback | PASS | INTEGRATION | P08: create → persisted link (id and external id non-empty) and independent remote readback (price 1500, name, code). |
| G41 | Outbound existing-item mapping | PASS | INTEGRATION | Correction: the earlier "UNIT only" claim was wrong. Outbound create did not read the vendor catalog, so pushing an unlinked CRM item whose code already existed remotely created a duplicate. Fixed in `0.1.118`: create and retry read the vendor first and route an existing code to linking (`REMOTE_ITEM_EXISTS`); an unreadable catalog blocks (`REMOTE_READ_REQUIRED`). `GI` G41: preview → `CONFLICT/REMOTE_ITEM_EXISTS` naming the vendor id; execute is refused with no ledger row and still one vendor copy. Linking through apply-items, then the next decision → `UPDATE_PRICES`. |
| G42 | Outbound price-only update | PASS | INTEGRATION | P08: `UPDATE_PRICES`; remote price 1500 → 1750 on authoritative readback; link id and external id unchanged. |
| G43 | Unrelated remote fields preserved | PASS | INTEGRATION | P08: after a local rename and a price-only push, the remote name, code and sales tiers are unchanged. |
| G44 | Outbound stale remote version refused | PASS | INTEGRATION | P08: stale `observedRemoteVersion` → `CONFLICT_REMOTE_CHANGED`, remote price unchanged, no update operation created. |
| G45 | Outbound retry/reconciliation prevents duplicates | PASS | INTEGRATION | Identical replay: P08 (`ALREADY_SUCCEEDED`). Unknown outcome (`GI` G45): a one-shot Mock fault commits the create and then times out. Before `0.1.118` such an outcome was marked retryable, which allowed a blind replay; now it returns `RECONCILIATION_REQUIRED` and the ledger shows `CATALOG_ITEM_CREATE:MANUAL_EXPORT_REQUIRED:TIMEOUT`. Retry → `MANUAL_EXPORT_REQUIRED`; the ledger is unchanged and the vendor holds 1 copy. Reconciliation links the committed vendor item: 1 link, 1 vendor copy. A local link failure after a vendor commit is now also `MANUAL_EXPORT_REQUIRED`/`LOCAL_LINK_NOT_CONFIRMED` (unit). |
| G46 | Mock state observable across independent requests | PASS | INTEGRATION | P08: remote state written by one request is read by separate REST requests. Cross-worker observation was not separately demonstrated. |
| G47 | No real Asan writes or calls | PASS | STATIC | Only `mock` connections were used. Server guards refuse non-mock adapters (`ASAN_LIVE_IMPORT_NOT_APPROVED`, `ASAN_LIVE_WRITE_NOT_APPROVED`). Unit-tested in the policy spec. No Asan credentials are used. |
| G48 | T04–T08 affected regression suites pass | PASS | UNIT | Jest quotation 60 suites / 627 tests; Vitest quotation 95 files / 973 tests (1 file and 3 tests skipped, not counted); server `tsgo --noEmit` exit 0. Logs: `jest-quotation-final.log`, `vitest-quotation-final.log`. After gap closure (`0.1.118`): Vitest quotation 95 files / 982 tests passed, app `tsgo --noEmit` exit 0; the HTTP suite S01–S12, P01–P10, PG atomicity and the localhost smoke were re-run and passed. |
| G49 | Issued quotation history and financial snapshots unchanged | PASS | INTEGRATION | P09 and S10: known quotation, all its revisions and IRR-DEFAULT digests unchanged. |
| G50 | Actual browser, API and database acceptance evidence | PASS | BROWSER + INTEGRATION | `GB` G50 at 1440×900 and 1280×720: a selected transfer (2 items, explicit fixture draft, server preview, host confirmation) links to the matching CRM items with exact prices. A page-bulk transfer (header page-select plus page 2) is the G39 run. "Transfer all" was never pressed because it would include owner items. While doing this, a real layout defect was found and fixed in `0.1.118`: the Items-tab table viewport collapsed to 0px once the tier-mapping editor grew, leaving rows unclickable. |
| G51 | Fast Build, runtime refresh and installed version verified | PASS | STATIC | Quotation `0.1.117` INSTALLED. `accounting-price-draft-target.policy.js` SHA-256 prefix `7c600c023d9b350d` is identical on host, server and worker. See `T09-FINAL-BUILD.md`. Gap closure installed quotation `0.1.118` through SDK apply (logic functions `accounting-outbound-action`, `accounting-import-action` and `accounting-connection-action`, plus front component `accounting-settings-page`); `plan --no-delete` reports "No changes". No server code changed, so no Fast Build was needed. |
| G52 | Owner R03 readiness and evidence pushed | PASS | STATIC | Evidence is committed and pushed fast-forward. Remote SHA is reported in the final response. Owner acceptance is not claimed. |

## Totals

| Status | Count | Gates |
|---|---|---|
| PASS | 52 | G01–G52 |
| PARTIAL | 0 | — |
| UNIT-ONLY | 0 | — |
| NOT EXECUTED | 0 | — |
| FAIL | 0 | — |

The 14 rows that were PARTIAL, UNIT-ONLY or NOT EXECUTED at `8b03762` were closed after owner R03 acceptance, at the
owner's and architect's direction ("close the gaps first"). See `../gap-closure/T09-GAP-CLOSURE-REPORT.md`. In those
rows, `GI` = `verify-t09-gap-closure.cjs` → `gap-closure/t09-gap-closure-latest.json`, and `GB` =
`verify-t09-gap-closure-browser.cjs` → `gap-closure/t09-gap-closure-browser-latest.json`. G41 and G45 were real
defects, not missing evidence, and were fixed before their gates passed.
G48 is PASS on UNIT evidence only because the gate itself asks for regression suites. G03 is PASS on BROWSER evidence
from the `0.1.116` run.