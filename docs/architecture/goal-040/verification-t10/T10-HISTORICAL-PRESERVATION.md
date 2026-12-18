# T10 — Historical and unrelated data preservation (§25, G63)

## Method

`packages/twenty-apps/internal/quotation/scripts/verify-t10-preservation.cjs` (read-only SQL).

- `snapshot` taken before the T10 acceptance runs: `preservation/t10-preservation-snapshot.json` (taken `2026-12-18T07:55:28Z`).
- Protected set: every row created before the T10 cutoff `2026-12-18T09:26:46+03:30` (commit time of the T10 baseline HEAD `5035645`), per class.
- Digest per class: row count + `md5(string_agg(to_jsonb(row)::text order by id))` over **all columns** (including audit columns) + count of protected rows with `updatedAt` after the cutoff. At snapshot time every class had `updatedSinceCutoff = 0`.
- `compare` after all T10 and regression runs: `preservation/t10-preservation-snapshot-compare.json`, log `logs/preservation-compare.log`.

In addition, the integration suite and both browser viewports take their own before/after digests of persons, companies, party links, operations, connections and the Mock vendor documents around every run (T10-BROWSER-ACCEPTANCE, T10-INBOUND-HTTP-ACCEPTANCE).

## Final compare

| Class (§25 item) | Protected rows | Before | After | Result |
|---|---|---|---|---|
| unrelated native persons | 249 | `c5634c78…` | `c5634c78…` | PASS |
| unrelated native companies | 59 | `732014c2…` | `732014c2…` | PASS |
| active accounting party links | 121 | `cfcc5edc…` | `cfcc5edc…` | PASS |
| retired accounting party links (tombstones) | 0 | none | none | PASS |
| accounting operation ledger | 64 | `da667470…` | `da667470…` | PASS |
| accounting connections incl. price-tier mappings | 24 | `7bf94014…` | `056f5b6b…` | digest differs — audit-only, see below |
| accounting finance access | 0 | none | none | PASS |
| catalog items | 402 | `ade3f434…` | `ade3f434…` | PASS |
| accounting item links | 415 | `210b3dcc…` | `210b3dcc…` | PASS |
| price lists | 385 | `7467b590…` | `7467b590…` | PASS |
| IRR-DEFAULT versions | 3 | `48dc7639…` | `48dc7639…` | PASS |
| IRR-DEFAULT prices | 1134 | `b2fb243a…` | `b2fb243a…` | PASS |
| published price-list versions | 137 | `f3cf3a57…` | `f3cf3a57…` | PASS |
| draft price-list versions | 154 | `723976de…` | `723976de…` | PASS |
| historical price rows (all prices incl. unrelated drafts) | 1824 | `09f9a437…` | `09f9a437…` | PASS |
| customer-to-quotation links | 15 | `250e141c…` | `250e141c…` | PASS |
| issued quotations | 57 | `cc22abba…` | `cc22abba…` | PASS |
| draft quotations | 313 | `9b661ec3…` | `9b661ec3…` | PASS |
| quotation lines | 190 | `74b6f2c3…` | `74b6f2c3…` | PASS |
| quotation revisions and sealed snapshots | 39 | `d904222c…` | `d904222c…` | PASS |
| quotation shares | 8 | `a5cfd23b…` | `a5cfd23b…` | PASS |
| quotation sequences | 1 | `1100e06c…` | `1100e06c…` | PASS |

The compare script exits `1` (`T10_PRESERVATION_FAIL`) because it is byte-strict; the one differing class is explained here rather than hidden.

### Accounting connections: audit metadata only, caused by the T09 regression harness

- T10's own suites left this class byte-identical: integration (`7bf94014…` → `7bf94014…`, `integration/t10-party-integration-1797581833673.json`) and browser (`7bf94014…` → `7bf94014…` at both viewports).
- The digest changed during the §27 re-run of the accepted T09 scripts. Two connection rows were rewritten at the cleanup times of `verify-t09-gap-closure.cjs` (RIAL Mock `8343ab54-…`, 08:26:54Z) and `verify-t09-gap-closure-browser.cjs` (default Mock `0f547f61-…`, 08:28:58Z). Both scripts finish by saving the price-tier mapping set they found at start (0 entries for both connections) through the product mapping action.
- Reproduction with full-row capture before and after one more run of each script (`logs/connection-audit-diff.log`; full rows not committed): exactly three values change per row — the row `updatedAt`, `financialSettings.updatedAt` and `financialSettings.priceTierMappingRevision` (a new concurrency token issued on every save). The mapping entries, adapter, dataset binding, default flag, money unit and every other column are unchanged; `priceGroupMappings` is `NULL` on all 24 connections.
- The original revision tokens are not recoverable (they are not stored anywhere else) and have no business meaning beyond optimistic concurrency; restoring them by hand would itself be an unrecorded write. Disposition: **price-tier mappings and accounting-to-price-list relationships preserved; audit metadata of two connections refreshed by the T09 test harness**. Recommendation for the T09 harness: skip the restore save when the mapping set is unchanged.

## Residue left by the T09 regression scripts, removed by id

A sweep of every row created after the T10 cutoff found live rows that the accepted T09 scripts do not clean up (T10's own suites left none: their cleanup counts and `leftoverTagged 0` are in the browser and integration evidence):

| Residue | Origin | Action |
|---|---|---|
| 3 `_accountingSyncOperation` rows (`CATALOG_ITEM_CREATE`/`UPDATE` on fixture items already deleted) | P08 of `verify-t09-price-transfer-acceptance.cjs`, S11 of `verify-t09-final-closure-http.cjs` | deleted by id |
| 2 vendor items in the RIAL Mock document (`922362691` «T09 outbound PT 1797582342718», `982397917` «T09 outbound 1797582379942») | same outbound pushes | removed by `externalItemId` in a transaction guarded on the current md5; the document md5 returned exactly to the value recorded by the T10 integration run before the regression (`3c482fc5…`); catalog snapshot cache refreshed |
| 7 `_price` rows on soft-deleted T09 fixture versions | `verify-t09-price-transfer-acceptance.cjs` | deleted by id |
| 349 `timelineActivity` rows whose target is a T09 fixture or was nulled by a fixture hard-delete | automatic activity entries for T09 fixtures | deleted by id |

Kept on purpose: the 2 `timelineActivity` «recordUpdated» rows on the two pre-T10 connections (audit trail of the connection metadata change above), and the T09 fixture price lists, versions, item links and prices that the T09 harness soft-deletes by design (all created after the cutoff, all `deletedAt` set). Every removed id is listed in `logs/t09-regression-residue-cleanup-ids.log`. After cleanup: live rows created after the cutoff = 0 for persons, companies, party links, operations, catalog items, item links, price lists, versions, prices and quotations.

## Other §25 items

| Item | Where verified | Result |
|---|---|---|
| Customer-to-price-list relationships | the schema has no direct Person/Company → PriceList relation; the price list chosen for a customer is held on quotations and lines (`selectedPriceListId`) → issued/draft quotation and line classes; customer fields → persons/companies classes | unchanged |
| Accounting-to-price-list relationships, price-tier mappings | connection `priceGroupMappings` (`NULL` on all 24) and the tier mapping entries in `financialSettings` (above) | unchanged content |
| Financial snapshots and sealed documents | revisions and sealed snapshots class | unchanged |
| Orphan timeline rows for Person/Company | `timelineActivity` rows whose target Person/Company no longer exists | 0 overall, 0 created since the cutoff |
| Fixture cleanup | integration and browser suites delete only ids they created and tracked (customers, links, operations, timeline rows, Mock vendor rows by code); no deletion by name, prefix or dataset; `leftoverTagged 0` | PASS |
| Owner tombstones | tombstone class unchanged; E08 uses its own tombstone fixture and removes it by id | PASS |
| Owner data modified to build fixtures | none; fixtures are new synthetic records and vendor rows | PASS |

## Status

G63 (T09 catalog, pricing and historical records unaffected): **PASS** — every catalog, price, price-list, IRR-DEFAULT, quotation and snapshot class is byte-identical; the connection class difference is limited to audit metadata written by the T09 regression harness and is documented above.
