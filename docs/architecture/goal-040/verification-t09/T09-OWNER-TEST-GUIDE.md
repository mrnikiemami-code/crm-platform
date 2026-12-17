# T09 — Owner test guide (R03)

Runtime: `http://localhost:3001` (API `http://localhost:3002`)  
App: `پیش‌فاکتور` **0.1.114** INSTALLED  
Workspace host (required for correct workspace): `glorious-aqua-whale.localhost` → `127.0.0.1` in hosts

## Prerequisites

1. Hosts entry for the workspace subdomain (admin elevation).
2. Login as the usual Dev owner account.
3. Accounting connection = **Mock** (never live Asan).
4. T07 price-tier mapping already configured (SellPrice / SalesPrice / SalesPrice10 → PRICE_LIST destinations).
5. Each destination list has an explicit **writable DRAFT** version — do not use published versions.

## Catalog transfer

1. Open Accounting settings → کالا.
2. Mode «انتقال کالا بدون قیمت»: select ≤25 rows → preview → confirm → expect items/links only, **no** new draft price rows.
3. Mode «انتقال کالا همراه با قیمت»: select destinations + draft versions explicitly → preview shows additions/updates/refusals → confirm.
4. Cancel at confirmation → zero business writes.
5. Multi-batch (>25): expect per-batch commit reporting; stale revision stops further batches without claiming full rollback.

## Outbound Mock (optional R03)

1. With outbound flags enabled for Mock, preview then execute item create / price update.
2. Re-open catalog mapping / list items: created Mock codes remain visible after refresh (KV durable catalog).

## Price-list UI (T08 regression)

1. Open approved price-list solo record on the correct workspace host.
2. Confirm prior R02 visual criteria (full width, no nested cards, 51px rows, 236px price column, Persian digits, native toast, 760px picker).

## Do not

- Connect to or write real Asan.
- Expect automatic IRR-DEFAULT or “latest version” selection.
- Start T10.
- Treat this guide as owner acceptance — only the owner can accept R03.
