# T04 final evidence closure — SUMMARY

- **TASK:** CRM-G040-T04-FINAL-EVIDENCE-CLOSURE
- **STATUS:** COMPLETE (outstanding criteria closed)
- **VERIFIED HEAD:** `3737f08a3ad3062eca901ada1fa04fc845de517b`
- **RUNTIME IMAGE (reused, no rebuild):** `twenty-dev/crm129:c444cb990a5fbfd1290508ef957d8de599e9ccae` (`sha256:d334c79f…`)
- **PREVIEW:** `http://glorious-aqua-whale.localhost:3001` (Vite `:3001` → API `:3002`); Stimulsoft `http://127.0.0.2:3001` preserved
- **BUILD STATUS:** NO_REBUILD (source/metadata matched existing product image)

## Acceptance results (outstanding only)

| ID | Result | Proof |
|---|---|---|
| T04-09 | PASS | Inactive fixture `XTS\|false` readback; unknown `ZZZ` + inactive both `BASE_PRICE_CURRENCY_INVALID`, no rows |
| T04-10 | PASS | IRR UI `قیمت پایه ۱۸٬۰۰۰` vs DB `18000.000000`; USD fixture DB `12.345678` vs UI `۱۲٫۳۵` |
| T04-11 | PASS | Limited native permission denial; APPLICATION_ACCESS priced create → `BASE_PRICE_ACTOR_REQUIRED`, count 0→0 |
| T04-12 | PASS | Ordered Price/PriceList content SHA unchanged (`ce88e81c…` / `fff19711…`), counts 381/2 |
| T04-14 | PASS | Native create SERVICE+PRODUCT with prices; grid-cell edit `18000`→`18500.250000`; grid+DB parity |
| CLEANUP | PASS | New fixture IDs soft-deleted; leftover live count 0 |

Historic `verification-t04/` artifacts left unchanged (no patch-t04-results). Harness tip `f55355427c4` reviewed; closure scripts live under `final-closure/`.

## Blockers

None for the outstanding T04 evidence criteria. Credential rotation / T17–T18 remain open outside this gate. No T05.
