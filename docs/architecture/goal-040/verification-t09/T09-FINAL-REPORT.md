# T09 FINAL REPORT — READY_FOR_OWNER_R03_UAT

## Identity

| Field | Value |
|---|---|
| Branch | `feat/crm129-g040-fast-dev` |
| BASELINE SHA | `903d3c7cda8b3d1646a2449fb639a9a87b570859` |
| FINAL SHA | `ba53ac0533e7d112b3851a262f7ebd1ced7af906` |
| REMOTE SHA | `ba53ac0533e7d112b3851a262f7ebd1ced7af906` |
| PUSH STATUS | fast-forward OK (`903d3c7cda8..ba53ac0533e`) |
| INSTALLED APP VERSION | `0.1.114` / `INSTALLED` |
| Runtime | `http://localhost:3001` (API `:3002`) |
| Stopping condition | **READY_FOR_OWNER_R03_UAT** |
| Owner R03 acceptance | **NOT claimed** |
| T10 | **Not started** |

## What shipped

### A01–A03 (T08 close)

- Pricing unframe remains identity-based (solo price-list pricing component only).
- 12 visual findings: PASS via preserved T08-final evidence; pricing UI not modified in T09. Live harness re-run blocked on this machine without `glorious-aqua-whale.localhost` hosts elevation.
- A02: Apply installs and syncs; client generation fails querying missing `applicationCoreGraphqlSchema` on server `Query`. Field not present in this repo’s server schema; CLI/SDK expects a newer/missing GraphQL surface. **Install gate OK; client-gen residual documented — not treated as mandatory runtime blocker for R03 Mock UAT.**
- AD-G040-001 technical gates preserved; owner visual acceptance remains owner-owned.

### B01–B06 (inbound)

- Reused architect draft-target policy, tier mapping revision, ItemApply, Dispatch, ConnectionAuthority, PriceListVersionService.
- Temporary unversioned ban retained unless a valid `draftPriceTransferRequest` is present.
- Worker prepares exact SellPrice / SalesPrice / SalesPrice10 micros; client amounts never authoritative.
- Single Workspace ORM transaction for bounded batch; draft patch insert/update; CRM fields preserved on linked items.

### C01–C04 (UI)

- Dual modes: «انتقال کالا بدون قیمت» / «انتقال کالا همراه با قیمت».
- Explicit draft version pickers; preview/confirm; batch size 25; no silent downgrade of failed price transfer.

### D01–D03 (outbound)

- Existing Nest/worker item push path retained.
- Mock catalog mutations now durable via workspace KV (`mock-durable-catalog`) so independent requests/workers can observe writes.
- No live Asan.

## Verification summary

- Jest: item-apply 13, draft-target policy, item-apply.pg — PASS
- Vitest: outbound 24+, catalog bulk-transfer, durable mock — PASS
- Live PG: G32–G34 rollback/concurrency + exact draft price row — PASS (`pg-atomicity-results.json`)
- Fast Build hashes: `AccountingItemApplyService` `51432a7e…` host = server = worker
- Apply 0.1.114: metadata synced; client-gen error non-blocking for install

## Residuals (non-blocking for R03 technical readiness)

1. Windows hosts elevation required for live T08 visual harness on workspace subdomain.
2. SDK client-generation Query field mismatch (A02) — install still succeeds.
3. Owner must perform R03 UAT; this report does not fabricate acceptance.

## Next allowed step

Owner R03 UAT per `T09-OWNER-TEST-GUIDE.md`. Do not start T10 until R03 accepted and architect authorizes.
