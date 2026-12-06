# T01 — Focused test results

Harness: `packages/twenty-apps/internal/quotation/scripts/verify-t01-draft-save-runtime.cjs`  
Operator: `pilot.a@local.test` on Vite `:3001`  
Unauthorized actor: `pilot.b@local.test`  
Machine evidence: `t01-results.json`, `t01-final-ui.png`

| ID | Scenario | Result |
|---|---|---|
| T01-01 | Person draft create (real UI) | PASS — `6c8a4d3d-1036-4a92-80d4-110de61831d8` |
| T01-02 | Company draft create (real UI) | PASS — `14430940-fb6f-4571-987f-6d5592f62fbd` |
| T01-03 | Line unitRecordId persisted | PASS — `bc3ed603-47f8-4765-aeeb-b71619a29ee1` |
| T01-04 | Two dates UI Jalali → DB Gregorian | PASS — UI ۱۴۰۵/۰۹/۱۲ & ۱۵ → `2026-12-03` / `2026-12-06` |
| T01-05 | Reload keeps draft | PASS |
| T01-06 | Edit draft (notes) version 1→2 | PASS |
| T01-07 | Amounts/qty UI↔DB | PASS — qty `1.000000`, price `2500000.000000`, total `2725000.000000` |
| T01-08 | `pilot.b` save rejected, header count unchanged | PASS — `PERMISSION_MISSING`, count 264→264 |
| T01-09 | Null `unitRecordId` rejected, no write | PASS — `UNIT_MAPPING_REQUIRED`, count unchanged |
| T01-10 | Server/Worker same image; session save path | PASS |
| T01-11 | Reopen previous draft | PASS |
| T01-12 | Customer ids match DB | PASS — PERSON + COMPANY |

Unit: `quotationRouteAllowList.test.ts` — PASS.

## Sanitized HTTP (create)

```json
{
  "status": 201,
  "body": {
    "success": true,
    "quotationId": "6c8a4d3d-1036-4a92-80d4-110de61831d8",
    "version": 1,
    "status": "DRAFT",
    "message": "پیش‌نویس پیش‌فاکتور ذخیره شد"
  }
}
```

Request path: `POST /rest/quotation/actions` with `action: "save-draft"`
(session cookie). No tokens committed.
