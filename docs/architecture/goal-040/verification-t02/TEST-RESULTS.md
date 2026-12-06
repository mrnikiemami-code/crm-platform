# T02 — Test results

**Harness:** `packages/twenty-apps/internal/quotation/scripts/verify-t02-issuance-runtime.cjs`  
**Exit:** 0 — **14/14 PASS**  
**Issued fixture:** `QT-1405-000059` / quotation `3e22b645-ef14-4a29-8939-1fb8da06c26f`  
**Machine evidence:** `t02-results.json`, `t02-issuance-ui.png`, `http-evidence.json`, `db-evidence.json`, `hash-evidence.json`

| ID | Result | Evidence |
|---|---|---|
| T02-01 | PASS | Session `save-draft` → `PENDING_INTERNAL_APPROVAL` → `READY_TO_SEND`; DB number allocated |
| T02-02 | PASS | `QT-1405-000059`, version 3, `issuedAt` set |
| T02-03 | PASS | schemaVersion 2 snapshot: customer, lines (unit/qty/price/tax), totals (tax/duty/discount) |
| T02-04 | PASS | Independent canonicalize+sha256 matches stored `snapshotHash` |
| T02-05 | PASS | Person `nameFirstName` mutated; seal bytes/hash unchanged |
| T02-06 | PASS | Catalog price mutated to `9999999.000000`; seal hash unchanged |
| T02-07 | PASS | Incomplete unit → `UNIT_MAPPING_REQUIRED` |
| T02-08 | PASS | Tampered `totalExact` → `TOTALS_INCONSISTENT` |
| T02-09 | PASS | GraphQL `createQuotationRevision` → `REVISION_IMMUTABLE` |
| T02-10 | PASS | `SENT` keeps one revision / same hash |
| T02-11 | PASS | Limited actor `PERMISSION_MISSING`; header/revision counts unchanged |
| T02-12 | PASS | Prior revision hashes preserved (26→27) |
| T02-13 | PASS | `totalExact` `545.000000` ↔ micros `545000000`; qty/price micros + `unitRecordId` |
| T02-14 | PASS | UI shows number/status/history; screenshot `t02-issuance-ui.png` |

## Focused unit tests (no broad loop)

| Suite | Result |
|---|---|
| `quotation-revision.service.spec.ts` | 9/9 PASS |
| `quotation-revision-write-guard.spec.ts` | 11/11 PASS |

## Not repeated

T01 draft-save suite (architect-accepted). Live Asan. Docker image rebuild.
