# T09 — Browser acceptance

## T08 visual findings (A01 / G03 / G04)

Prior accepted technical evidence: `docs/architecture/goal-040/verification-t08-final/T08-FINAL-READY.md`  
Harness: `packages/twenty-apps/internal/quotation/scripts/verify-t08-final-visual.cjs`  
All 12 findings PASS at 1440×900 and 1280×720 on quotation `0.1.112`.

T09 did **not** modify `price-list-members` or pricing solo layout CSS. Changed front component: `accounting-settings-page` (catalog transfer dual mode only). Installed app at browser refresh: `0.1.114`.

Live re-run on this host: blocked — Windows hosts file cannot be updated without elevation for `glorious-aqua-whale.localhost`, and the logged-in `localhost` workspace does not host the isolated T08 price-list fixture (`t08-visual-rerun.log`). Status: **PASS by preserved T08 evidence + unchanged pricing component identity**. Owner visual acceptance remains owner-owned (not claimed).

## T09 catalog transfer UI (C01–C04)

Installed front checksum updated for `accounting-settings-page`. Dual modes:

1. «انتقال کالا بدون قیمت»
2. «انتقال کالا همراه با قیمت» with draft version pickers per PRICE_LIST destination

Vitest: `accounting-catalog-bulk-transfer.test.tsx` PASS (catalog-only path, cancel = zero writes).

Owner browser URLs (after hosts/DNS for workspace subdomain):

- Accounting settings: `http://glorious-aqua-whale.localhost:3001/` → تنظیمات حسابداری / کالا
- Price list solo (T08): `http://localhost:3001/object/priceList/bf2aadb6-7ee2-432e-aa33-df3a7bb38c7f` (requires correct workspace host)
