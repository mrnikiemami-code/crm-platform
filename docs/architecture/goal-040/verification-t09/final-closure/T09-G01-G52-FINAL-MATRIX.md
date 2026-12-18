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
| G04 | Unrelated native widgets retain their frames | NOT EXECUTED | — | The harness asserts that the pricing solo frame is unbordered (F03). It has no assertion that other widgets keep their frames. |
| G05 | SDK installation/client-generation investigated | PASS | STATIC | Root cause and repository CLI fix in `T09-SDK-CLIENTGEN-RESOLUTION.md`. Apply of `0.1.116` and `0.1.117` includes client generation (`sdk-apply-0.1.117.log`). `plan --no-delete` after `0.1.117`: "No changes" (`sdk-plan-after-apply-0.1.117.log`). |
| G06 | Catalog-only import creates no price rows | PASS | INTEGRATION | S01: price rows for the created item equal 0. |
| G07 | Single-item import into an explicit mapped draft | PASS | INTEGRATION | P07 second batch (1 item): 1 price written and a server receipt returned. P04 winning path. |
| G08 | Multiple items and multiple mapped price tiers | PASS | INTEGRATION | P02: items 1001 and 1002 × SellPrice and SalesPrice#1. Exact amounts `450000.000000`/`420000.000000` and `2000000.000000`/`1850000.000000`, version IDs, link IDs and receipts read back from SQL. |
| G09 | No implicit default-list fallback | PASS | INTEGRATION | P10 `no-implicit-default-list` → `PRICE_VERSION_TARGET_REQUIRED`, zero writes. P09: IRR-DEFAULT version digest unchanged. Policy UNIT also covers BASE mappings. |
| G10 | Missing draft refused with zero writes | PASS | INTEGRATION | S06, P10 (zero-write snapshot of drafts, links, items, prices and IRR digest). |
| G11 | Published version refused with zero writes | PASS | INTEGRATION | P06 (published fixture, `PRICE_VERSION_LOCKED`, no link created); S06. |
| G12 | Scheduled/historical published versions protected | PARTIAL | INTEGRATION + UNIT | INTEGRATION: scheduled (future `effectiveFrom`) in P04/P06; already-effective in P10 `effective-published-version`; all `PRICE_VERSION_LOCKED` with zero writes. A closed historical range cannot be created through the product (publish refuses `PRICE_VERSION_START_BEFORE_TODAY`, recorded in P10). Historical protection is the same `state !== 'DRAFT'` check, covered by UNIT only. No refusal was attempted against the owner's IRR-DEFAULT versions, to avoid any write risk. |
| G13 | Stale draft revision refused | PASS | INTEGRATION | P10 `stale-draft-revision` → `PRICE_VERSION_STALE` with zero writes. P07 replays batch-1 receipts → `PRICE_VERSION_STALE`. P04 import vs save. |
| G14 | Stale mapping revision refused | PASS | INTEGRATION | P10 `stale-mapping-revision` → `PRICE_TIER_MAPPING_CHANGED`. |
| G15 | Stale dataset or adapter binding refused | PASS | INTEGRATION | P10 `stale-adapter-version` and `stale-dataset-binding` → `ACCOUNTING_CONNECTION_CHANGED`. |
| G16 | Currency mismatch refused | PARTIAL | INTEGRATION + UNIT | INTEGRATION: a USD list cannot be mapped onto the IRR connection (P10 `currency-mismatch-mapping` → `PRICE_LIST_UNAVAILABLE`, mapping revision unchanged). The transfer-time `PRICE_COMMERCIAL_CURRENCY_MISMATCH` code is UNIT only. |
| G17 | Missing amount distinguished from zero | PARTIAL | INTEGRATION + UNIT | INTEGRATION: the Mock row without a price (5001) → `PRICE_TIER_AMOUNT_MISSING` with zero writes (P10). Preserving an explicit zero is UNIT only (the policy spec's "preserves explicit zero"). |
| G18 | Exact decimal values preserved | PARTIAL | INTEGRATION + UNIT | INTEGRATION: exact 6-decimal strings for integral Mock amounts (P02, P07). Fractional and sub-unit conversion is UNIT only (`asan-mapping` and money-unit tests). |
| G19 | Duplicate source tier refused | PASS | INTEGRATION | P10: two `SalesPrice#1` entries → `PRICE_TIER_BINDING_DUPLICATE`, mapping revision unchanged. |
| G20 | Invalid or unsupported price tier refused | PASS | INTEGRATION | P10: `SalesPrice#99` → `PRICE_TIER_POSITION_INVALID`, mapping revision unchanged. |
| G21 | Existing draft membership updated safely | PASS | INTEGRATION | P02: a pre-seeded draft row (`1.000000`) for item 1001 is updated in place (same row id) to `450000.000000` and reported as `updatedPrices`. |
| G22 | Unrelated draft prices remain unchanged | PASS | INTEGRATION | P02: an unrelated seeded row is byte-identical afterwards. P03: the full draft digest is unchanged after rollback. |
| G23 | No duplicate memberships | PASS | INTEGRATION | P02: zero `(version, item)` groups with more than one row. |
| G24 | Draft capacity limit enforced | PARTIAL | INTEGRATION + UNIT | INTEGRATION: a 26-selection apply is refused (`INVALID_INPUT`, zero writes). The per-draft row-count limit is not exercised. |
| G25 | Published and historical price rows unchanged | PASS | INTEGRATION | P09: digest of every price row and version of every non-fixture list is identical before and after the whole run. |
| G26 | Customer-to-price-list relationships preserved | PASS | INTEGRATION | P09: digest of `quotation.selectedPriceListId/Name` and `quotationLine.selectedPriceListId`. The schema has no other customer-level price-list column. |
| G27 | Accounting-to-price-list relationships preserved | PASS | INTEGRATION | P09: digest of every connection's `priceGroupMappings` plus the IRR-DEFAULT list and versions. Tier mappings on the test connection are test-owned and restored to empty at the end. |
| G28 | CRM name, code, description and unit preserved | PASS | INTEGRATION | P02: identity digest (name, kind, SKU, unit, description, active, unit record, accounting code, secondary name, base price, deleted) unchanged for the linked items. |
| G29 | Live-source and reverse-link conflicts refused | PARTIAL | INTEGRATION + UNIT | INTEGRATION: concurrent same-source apply keeps one link (S03). Seeded catalog identity conflict is refused (S02). A live reverse mapping is UNIT only. |
| G30 | Tombstones remain unchanged | UNIT-ONLY | UNIT | `accounting-item-apply.service.spec.ts` ("updates only the expected active generation"). Not executed against the database. |
| G31 | Deleted or inactive item targets refused | UNIT-ONLY | UNIT | "does not revive a deleted catalog target". `REMOTE_ITEM_INACTIVE` is excluded from every integration selection, not asserted as a refusal. |
| G32 | Forced failure causes complete batch rollback | PASS | INTEGRATION | P03: failure after the first item's real price writes inside the Workspace ORM transaction (`PRICE_VERSION_SAVE_FAILED`). Link, sell price and sales price counts are 0 and the draft digest is unchanged. S02: catalog-level rollback. |
| G33 | No orphan items, prices or links after rollback | PASS | INTEGRATION | P03 and S02 SQL readback. |
| G34 | Two concurrent writers cannot create duplicate or partial state | PASS | INTEGRATION | S03 import vs import (one success, one link, one item). P04 import vs save. |
| G35 | Concurrent draft save/import/publication serialized or refused | PASS | INTEGRATION | P04: apply vs save (exactly one wins, loser `PRICE_VERSION_STALE`, no link from the loser). Apply vs publish (exactly one wins, published version keeps its price-row count, loser `LOCKED`/`STALE`). Later save → `PRICE_VERSION_LOCKED`. |
| G36 | Limited-role and unauthorized API access refused | PASS | INTEGRATION | S07 (limited role), S08 (no token). |
| G37 | Cancellation produces zero business-data writes | UNIT-ONLY | UNIT | Vitest bulk-transfer cancel tests. Read-only preview is integration zero-write (S05, P05), but a browser-driven cancel was not executed. |
| G38 | Double submission and retry safety | PASS | INTEGRATION | S03 duplicate concurrent submission. P07 replay of stale receipts → `PRICE_VERSION_STALE`. P08 outbound replay → `ALREADY_SUCCEEDED`, one operation and one link. |
| G39 | Multi-batch partial completion reported accurately | PARTIAL | INTEGRATION + UNIT | INTEGRATION: P07 server outcomes for 25+1 (25 and 1 prices created, receipts, 26 links, stale refusal between batches). Client-side partial-completion reporting is UNIT only. |
| G40 | Outbound Mock item creation with readback | PASS | INTEGRATION | P08: create → persisted link (id and external id non-empty) and independent remote readback (price 1500, name, code). |
| G41 | Outbound existing-item mapping | PARTIAL | INTEGRATION + UNIT | INTEGRATION: price-only update through the existing persisted link. Linking a pre-existing, unlinked remote item from the outbound side is UNIT only (`outbound-plan.test.ts`). |
| G42 | Outbound price-only update | PASS | INTEGRATION | P08: `UPDATE_PRICES`; remote price 1500 → 1750 on authoritative readback; link id and external id unchanged. |
| G43 | Unrelated remote fields preserved | PASS | INTEGRATION | P08: after a local rename and a price-only push, the remote name, code and sales tiers are unchanged. |
| G44 | Outbound stale remote version refused | PASS | INTEGRATION | P08: stale `observedRemoteVersion` → `CONFLICT_REMOTE_CHANGED`, remote price unchanged, no update operation created. |
| G45 | Outbound retry/reconciliation prevents duplicates | PARTIAL | INTEGRATION + UNIT | INTEGRATION: identical replay → `ALREADY_SUCCEEDED`, operation and link counts stay `1|1`. Reconciliation after an unknown outcome is UNIT only. |
| G46 | Mock state observable across independent requests | PASS | INTEGRATION | P08: remote state written by one request is read by separate REST requests. Cross-worker observation was not separately demonstrated. |
| G47 | No real Asan writes or calls | PASS | STATIC | Only `mock` connections were used. Server guards refuse non-mock adapters (`ASAN_LIVE_IMPORT_NOT_APPROVED`, `ASAN_LIVE_WRITE_NOT_APPROVED`). Unit-tested in the policy spec. No Asan credentials are used. |
| G48 | T04–T08 affected regression suites pass | PASS | UNIT | Jest quotation 60 suites / 627 tests; Vitest quotation 95 files / 973 tests (1 file and 3 tests skipped, not counted); server `tsgo --noEmit` exit 0. Logs: `jest-quotation-final.log`, `vitest-quotation-final.log`. |
| G49 | Issued quotation history and financial snapshots unchanged | PASS | INTEGRATION | P09 and S10: known quotation, all its revisions and IRR-DEFAULT digests unchanged. |
| G50 | Actual browser, API and database acceptance evidence | PARTIAL | BROWSER + INTEGRATION | API and database evidence is extensive (above). Browser evidence is the authenticated localhost smoke (root, people, price lists, accounting settings) and the T08 visual run. A browser-driven selected or bulk price transfer was NOT executed. |
| G51 | Fast Build, runtime refresh and installed version verified | PASS | STATIC | Quotation `0.1.117` INSTALLED. `accounting-price-draft-target.policy.js` SHA-256 prefix `7c600c023d9b350d` is identical on host, server and worker. See `T09-FINAL-BUILD.md`. |
| G52 | Owner R03 readiness and evidence pushed | PASS | STATIC | Evidence is committed and pushed fast-forward. Remote SHA is reported in the final response. Owner acceptance is not claimed. |

## Totals

| Status | Count | Gates |
|---|---|---|
| PASS | 38 | G01–G03, G05–G11, G13–G15, G19–G23, G25–G28, G32–G36, G38, G40, G42–G44, G46–G49, G51, G52 |
| PARTIAL | 10 | G12, G16, G17, G18, G24, G29, G39, G41, G45, G50 |
| UNIT-ONLY | 3 | G30, G31, G37 |
| NOT EXECUTED | 1 | G04 |
| FAIL | 0 | — |

Every PARTIAL, UNIT-ONLY and NOT EXECUTED row names its gap above. None of them is reported as integration PASS.
G48 is PASS on UNIT evidence only because the gate itself asks for regression suites. G03 is PASS on BROWSER evidence
from the `0.1.116` run.