# T01 — Final runtime gate results

**Run HEAD:** `81e9a2213caeadab6ed841a91c1e9faffdff50b1`  
**Harness:** architect revision `49b452420fa` (exact UI reopen + explicit fixtures)  
**Mode:** one-shot; no source edits; no retry  
**Auth:** `CRM129_AUTH_STATE` + `CRM129_LIMITED_AUTH_STATE` (outside Git)  
**Fixtures:** `CRM129_T01_TEST_PERSON_ID` / `CRM129_T01_TEST_COMPANY_ID` (synthetic Dev UUIDs)  
**Artifact:** `t01-results.json`, `t01-final-ui.png`

| ID | Scenario | Result |
|---|---|---|
| T01-01 | Person draft create (real UI) | PASS — `039d0d5d-4f73-4183-aa85-11598cbd34af` |
| T01-02 | Company draft create (real UI) | PASS — `99e80300-95ba-4258-bbfc-63ef71287283` |
| T01-03 | Line `unitRecordId` persisted | PASS |
| T01-04 | Two dates UI Jalali → DB Gregorian | PASS |
| T01-05 | Reload exact UI snapshot (customer/dates/catalog/unit/qty/price/total) + DB | PASS — all `uiExactMatches` true |
| T01-06 | Edit notes version 1→2 | PASS |
| T01-07 | qty/unitPrice/tax/duty/totals payload↔DB | PASS |
| T01-08 | Limited actor + valid payload → `PERMISSION_MISSING`; headers/lines unchanged | PASS — 274→274 / 85→85 |
| T01-09 | Null unit → `UNIT_MAPPING_REQUIRED` | PASS |
| T01-TAMPER-TOTALS | Inflated total → `TOTALS_INCONSISTENT` | PASS |
| T01-10 | Image id/digest equal + source checksums match HEAD | PASS — `committedSourceMatches: true` |
| T01-11 | Reopen exact UI snapshot + DB | PASS — all `uiExactMatches` true |
| T01-12 | Customer UUIDs (PERSON + COMPANY) | PASS |

**SUMMARY:** pass=14 fail=0 exit=0

## T01-07 financial contract

| Field | Value |
|---|---|
| quantityExact | `1.000000` |
| unitPriceExact | `2500000.000000` |
| taxExact (header/line) | `225000.000000` |
| dutyExact | `75000.000000` |
| totalExact | `2725000.000000` |
