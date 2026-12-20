# CRM-G040-T12 — Compact Verification Report

- **Task**: `CRM-G040-T12` — customer commercial information and restricted read-only customer financial report
- **Status**: `STOP_FOR_OWNER_R04_REVIEW` (T13 not started)
- **Branch / baseline**: `feat/crm129-g040-fast-dev` / `a53bf44c72c22544a2ef16d1dad37961dbda340d`
- **Installed app**: `quotation@0.1.128` (`50a8667b-39cc-4e1c-ae3b-dab5ec41d117`), `yarn dev:cli -r dev-crm129 apply --no-delete` (3 changes, API client generated); follow-up `plan --no-delete`: "No changes"
- **Runtime**: `http://localhost:3001` (Vite), API `http://localhost:3002/healthz` ok
- **Fast Build SHA-256** (`dist/modules/quotation/services/accounting-customer-finance.service.js`), host = `twenty-server-1` = `twenty-worker-1`: `38371d6c5c26cb5c6e866459bf27a553c5c79f1a2b45136d0282b151207ef3ef`
- No image rebuild, new branch, worktree, database, port or workspace. No real Asan call or write; T19/T20 not authorized.

## Audit result — reused, not recreated

Already present from T06/T10/T11 and kept as the single authority: customer-group → price-list resolution and explicit group mapping (`AccountingConnectionAuthorityService.resolveCustomerPriceList` / `mapCustomerPriceGroup`), the draft-form suggestion button (never auto-applies), separate `paymentTerms` / `paymentDueDate` / `expiresAt` fields, the restricted finance service with append-only `accountingFinanceAccess` audit, the finance and commercial sub-panels of the customer section, and the T10 customer grid (incoming/outgoing grids, single/multiple/all-eligible transfer, fixed operations column).

## Gaps closed

| Gap | Change |
|---|---|
| Finance report could never disclose: the audit insert had no `createdBy`/`updatedBy`, violating `createdByName NOT NULL`, so every live read failed closed with `ACCOUNTING_RUNTIME_UNAVAILABLE` | `accounting-customer-finance.service.ts` stamps the requesting member as actor on both read and reconciliation audit rows |
| Finance report only accepted Asan with a dataset binding (no dev connection has one), so the owner test "Mock report with financial role" was impossible | Mock adapter implements deterministic read-only `readCustomerFinance` / `readCustomerLedger` / `listCustomerProformas` (customer 106 reports no credit to exercise unavailable indicators); logic function and Nest accept a Mock destination; the returned observation must name the destination's real adapter; Asan still needs its read scope and dataset binding |
| Report source was hard-coded "آسان"; failures showed one generic message | Source, money unit and observation time labelled per adapter; failure codes mapped to specific Persian messages (role, unlinked customer, transport, incomplete data, runtime) |
| Customer group not visible in the draft form | Draft form shows the observed group and the suggested list with "applied only by your choice"; selection unchanged |
| Payment terms stayed editable on a locked form | Input disabled with the rest of the locked form |

## Verification

| Step | Result |
|---|---|
| `twenty-server` `npx tsgo -p tsconfig.json --noEmit` | exit 0 |
| Quotation app `npx tsc -p tsconfig.json --noEmit` | exit 0 |
| Jest `accounting-customer-finance.service.spec.ts` (Mock destination, spoofed adapter, unbound Asan, actor on audit) | 9/9 |
| Vitest directly affected (mock finance fixtures, outbound/visitor/import/party services) | 8 files, 82/82 |
| oxlint touched files | 0 errors |
| `scripts/verify-t12-acceptance.cjs` (real Nest + PostgreSQL + Mock + Edge on :3001) | 7/7 PASS, `T12_ACCEPTANCE_OK` (`t12-acceptance-latest.json`, stamp `1797770401517`) |

Acceptance details:

- **T12-01 customer transfer**: limited role `FORBIDDEN`; single (1 link) and multiple (2 links) transfers; repeat is `unchanged`, no duplicate.
- **T12-02 group suggestion**: group `7` observed; limited mapping `FORBIDDEN`; stale group `RECONCILIATION_REQUIRED`; mapped list `T07-UAT-WHOLESALE` suggested; existing draft row byte-identical (no silent repricing).
- **T12-03 payment terms**: due date after expiry persists; moving expiry leaves due date unchanged; clearing due date keeps expiry; `selectedPriceListId` stays null.
- **T12-04 finance report**: limited `FORBIDDEN` with no audit row; caller-supplied external ID ignored; Mock summary with `RIAL`, `observedAt`, `MOCK_FIXTURE`, `certified:false`; audit `REQUESTED:AUTHORIZED` then `COMPLETED:OBSERVATION_RETURNED`, no amounts stored; customer 106 returns null credit fields; ledger 3 rows within range, proformas 2 of 2; 150-day range and count 101 `INVALID_INPUT`, unlinked customer `ACCOUNTING_PARTY_IDENTITY_CONFLICT`, all without audit or vendor read; record-page status (ordinary profile) carries link metadata only.
- **T12-05 isolation**: second-workspace token refused for finance, price-list suggestion and transfer; no audit row for that actor.
- **T12-06 browser**: customer grid with operations column and both directions; finance panel shows the specific unlinked-customer message for the owner default connection; draft form shows saved terms `اعتباری`, due date and price list; limited user is not offered the section.
- **T12-07 preservation**: pre-run digests of quotations, connections, owner default connection `0f547f61`, party links, finance audit, persons and price lists identical after cleanup. The run's own append-only finance audit rows are intentionally kept.

The first acceptance run (`logs/acceptance-run-1.log`) found the audit defect above and two harness issues (transfer eligibility filter narrower than the grid rule; text locator). The server was rebuilt once more; `logs/build-twenty-server-final.log` is the deployed build.

The SDK remote's temporary API key had expired; a new one-day key was generated with the server's `workspace:generate-api-key` command for the apply.
