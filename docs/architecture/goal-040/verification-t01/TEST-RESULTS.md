# T01 — Focused test results (architect audit closure)

Harness: `packages/twenty-apps/internal/quotation/scripts/verify-t01-draft-save-runtime.cjs`  
Auth: `CRM129_AUTH_STATE` + `CRM129_LIMITED_AUTH_STATE` (outside Git)  
Machine evidence: `t01-results.json`, `t01-final-ui.png`, `SECURITY-CREDENTIALS.md`

| ID | Scenario | Result |
|---|---|---|
| T01-01 | Person draft create (real UI) | PASS — `abb7a442-5f72-496f-8114-d691fc2bdfc8` |
| T01-02 | Company draft create (real UI) | PASS — `1406071b-6f65-4b34-8ddf-dba1e6678b55` |
| T01-03 | Line `unitRecordId` persisted | PASS — `bc3ed603-47f8-4765-aeeb-b71619a29ee1` |
| T01-04 | Two dates UI Jalali → DB Gregorian | PASS — ۱۴۰۵/۰۹/۱۲ & ۱۵ → `2026-12-03` / `2026-12-06` |
| T01-05 | Reload: id, customer present, dates, catalog/unit, amount | PASS |
| T01-06 | Edit draft notes version 1→2 | PASS |
| T01-07 | qty / unitPrice / tax / duty / totals payload↔DB | PASS — see financial block below |
| T01-08 | Limited actor + **valid** successful payload → `PERMISSION_MISSING`; headers **and** lines unchanged | PASS — 272→272 / 83→83 |
| T01-09 | Null `unitRecordId` → `UNIT_MAPPING_REQUIRED`; no write | PASS |
| T01-TAMPER-TOTALS | Inflated `totalExact` → `TOTALS_INCONSISTENT`; no write | PASS |
| T01-10 | Server/Worker image id+digest equal; source checksums; no fallback OR | PASS |
| T01-11 | Reopen: id, customer, dates, unit, qty, unitPrice, total | PASS |
| T01-12 | Customer UUIDs match DB (PERSON + COMPANY) | PASS |

## T01-07 financial contract (persisted)

| Field | Expected (atomic plan) | DB |
|---|---|---|
| quantityExact | `1.000000` | `1.000000` |
| unitPriceExact | `2500000.000000` | `2500000.000000` |
| line taxExact | `225000.000000` | `225000.000000` |
| line totalExact | `2725000.000000` | `2725000.000000` |
| header grossExact | `2500000.000000` | `2500000.000000` |
| header taxExact | `225000.000000` | `225000.000000` |
| header dutyExact | `75000.000000` | `75000.000000` |
| header totalExact | `2725000.000000` | `2725000.000000` |

## T01-10 runtime

- Image tag: `twenty-dev/crm129:0d9a2a64a15362ac4976d5a2dbdb44bbcc322f33`
- Image id (server=worker): `sha256:0658f8c1ca6a1873aa999e2a97d1f415adfb3fd60c54a76a56deb119ff8ba32b`
- Repo digest: `twenty-dev/crm129@sha256:0658f8c1ca6a1873aa999e2a97d1f415adfb3fd60c54a76a56deb119ff8ba32b`
- Checksums: `quotationRouteAllowList.ts`, `quotation-draft-form.tsx` recorded in `t01-results.json` → `runtime.checksums`

## Server financial validation

AtomicSaveRequest does **not** bypass Nest totals: tampered `totalExact=999999999.000000` returned `TOTALS_INCONSISTENT` with unchanged header/line counts.
