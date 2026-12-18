# T10 — Final report: bidirectional Person & Company accounting integration (§31, §32)

**Stop state: `READY_FOR_OWNER_T10_UAT`.** Owner acceptance is not claimed. T10 owner UAT is a focused technical handoff, not a numbered roadmap review; R04 stays at the end of T12. T11 waits for architect authorization; T12 not started.

| Field | Value |
|---|---|
| BASELINE SHA | `8b03762b247251cb5690b254d64942d42f2be68a` (`git merge-base --is-ancestor` exit 0; T09 gap closure `5035645eee823c829598d75c5c6a4c062880cb7c` on top) |
| FINAL SHA (implementation, tests, scripts, evidence) | `f5736d1f94db42ce6c06aa9810833568203d24e2` |
| REMOTE SHA (after that push, fetched) | `f5736d1f94db42ce6c06aa9810833568203d24e2` |
| PUSH STATUS | fast-forward OK (`5035645eee8..f5736d1f94d`) on `feat/crm129-g040-fast-dev`; this report is committed as a fast-forward documentation commit on top |
| R03 ENTRY STATUS | owner explicitly accepted R03; T09 residual gaps closed first (`5035645`, T09 matrix 52/52); architect authorized T10 |
| INSTALLED APP VERSION | quotation `0.1.120` |
| BACKEND TYPECHECK | `npx tsgo -p tsconfig.json --noEmit` in `twenty-server`: exit 0, 0 errors (`logs/server-tsgo.log`) |
| FRONTEND TYPECHECK | `twenty-front` tsgo exit 0, 0 errors (`logs/front-tsgo.log`; not modified by T10); quotation app `tsc --noEmit` exit 0 (`logs/app-tsc.log`) |
| SDK CLIENT GENERATION | PASS with the repository SDK CLI (`yarn dev:cli -r dev-crm129 apply --no-delete`): API client generated, `✓ Synced (52 files)`, exit 0; follow-up `plan` "No changes" (`logs/sdk-apply-0.1.120.log`, `logs/sdk-plan-after-apply-0.1.120.log`). The published CLI (`twenty-sdk` 2.42.0) cannot generate the client against this server and was not used for the final deploy |
| JEST RESULTS | server quotation module (all T10 server code and its neighbours): 60 suites, 643/643 passed, 0 skipped (`logs/server-jest-quotation.log`) |
| VITEST RESULTS | quotation app: 95 files, 994 passed, 3 skipped by default; the 3 skipped scale tests run explicitly with `CRM129_SCALE=1`: 8/8 passed. 1002 executed, none left skipped (`logs/app-vitest.log`, `logs/app-vitest-scale.log`) |
| G01–G65 | **65 PASS / 0 FAIL / 0 BLOCKED** (T10-G01-G65-ACCEPTANCE-MATRIX) |
| FAST BUILD STATUS | PASS — `nx build twenty-server --skip-nx-cache`, copied into `twenty-server-1` and `twenty-worker-1`, healthy; image `twenty-dev/crm129:1c6346fb7343…` unchanged, no container recreation |
| AUTHENTICATED LOCALHOST ORIGIN | `http://localhost:3001` (server `FRONTEND_URL=http://localhost:3001`, `IS_MULTIWORKSPACE_ENABLED=false`); browser suite asserts the origin on every navigation |
| REMAINING BLOCKERS | none |

## Result areas

| Area | Result | Evidence |
|---|---|---|
| Inbound Person/Company | PASS — read-only paged preview (zero writes, vendor md5 unchanged); native Person and Company created with their link atomically; existing records linked without touching CRM fields; version refresh without profile replacement; explicit field-scoped profile update with stale-remote/stale-CRM refusal; accurate per-row results in a mixed batch | T10-INBOUND-HTTP-ACCEPTANCE (A01–A07, E01–E04) |
| Outbound Person/Company | PASS — preview → confirm → durable claim → Mock create → independent readback → link and ledger; Company sent as a legal entity; update with reviewed remote version; full replacement preserves every remote-only field; unsupported CRM fields never sent; success is never read as a customer code | T10-OUTBOUND-HTTP-ACCEPTANCE (B01–B06) |
| Existing customer link | PASS — outbound create refused with `ASAN_CUSTOMER_ALREADY_EXISTS` plus candidates, then explicit link: one mapping each, `vendorCopiesAdded: 0`; identity conflicts (reverse link, unknown/mismatched type, duplicate code, national code, legal id, mobile, stale group) refused with zero writes and Persian reasons | T10-INBOUND/OUTBOUND, T10-IDENTITY-CONFLICT-MATRIX |
| Real ORM rollback | PASS — failure injected after the customer write (`MAPPING_WRITE`): no orphan Person, no partial link, blocker unchanged; retry after removing the blocker succeeds | T10-REAL-ORM-ROLLBACK (E05) |
| Real concurrency | PASS — 4× same inbound remote ⇒ 1 customer; 2 remotes claiming one record ⇒ 1 link; inbound link ‖ outbound create ⇒ one winner, one mapping; 3× outbound same customer ⇒ one vendor copy; distinct customers both persisted, catalog untouched; push ‖ connection retirement consistent | T10-REAL-CONCURRENCY |
| Retry / reconciliation | PASS — flags OFF and pre-write refusal leave nothing sent; remote-commit-then-timeout and remote-success-local-link-failure end `OUTCOME_UNCONFIRMED` / non-replayable, reconciled by explicit link; stale remote/preview/binding refused; identical replay returns the original result | T10-RETRY-RECONCILIATION (C01–C06, E07, E08) |
| Mock durability | PASS — creates and updates visible from a new invocation and adapter instance; deterministic remote identity; isolation by workspace and connection; concurrent writers lose nothing (mutating Mock requests serialised by `acquireMockVendorStateLock`) | T10-MOCK-DURABILITY |
| Security | PASS — limited role sees a restricted card and gets `FORBIDDEN` on every party action; anonymous `403`; foreign customer/connection ids refused; forged workspace/actor fields ignored; app-only callers refused; flags OFF ⇒ zero remote mutation, prior flag values restored; Mock-only, no live Asan | T10-SECURITY-ACCEPTANCE |
| Browser acceptance | PASS — W01–W15 plus no-page-errors and preservation, 17/17 at 1440×900 (`T10B932279`) and 17/17 at 1280×720 (`T10B121527`), API and database readbacks | T10-BROWSER-ACCEPTANCE, `logs/browser-run-final.log` |
| Historical data preservation | PASS — 21 of 22 protected classes byte-identical; the accounting-connection class differs only in three audit values written by the T09 regression harness (T10's own suites left it identical); T09 harness residue removed by explicit id | T10-HISTORICAL-PRESERVATION |
| Historical customer 29/29 | 29/29 dependencies preserved: 27 re-executed directly, 2 by documented equivalents that avoid owner-data writes; the original 29/29 run is HISTORICAL and not counted as current | T10-REGRESSION-RESULTS |
| T09 regression | 6/6 accepted T09 scripts re-run on the final artifacts, all exit 0 | T10-REGRESSION-RESULTS |

## Server/worker hashes (SHA-256, host = server = worker, all `match=True`)

| Artifact (`dist/modules/quotation/…`) | SHA-256 |
|---|---|
| `services/accounting-party-apply.service.js` | `2668ae75b5caaf011477c4bd7405af1628c88a114b619d02ec05a431f3a68b46` |
| `services/accounting-party-outbound.service.js` | `31e2d3c49c1aa23f8e4a215c529156e14676b702070467c6179e171b7f643e65` |
| `services/accounting-operation-dispatch.service.js` | `228d619494368b3e0208bc8020560b33dd307d9168f272ef42099a75a1b3858f` |
| `utils/accounting-connection-lock.util.js` | `15e729a75d4fbceae7ac4e4ebfbc207ce82ae699a5b9cc8f0b579e40a3f1d939` |

## Owner test URLs (step-by-step scenarios in T10-OWNER-TEST-GUIDE)

- Accounting settings, customers tab: `http://localhost:3001/page/20c28688-fc16-42f8-a231-9d5735d1b2c2`, then «مشتریان»
- Example Person (record card): `http://localhost:3001/object/person/006b8f4c-c810-4204-b20e-ded880b3f184`
- Example Company (record card): `http://localhost:3001/object/company/7604867f-1335-4211-afb5-d62e447d1a18`
- People list: `http://localhost:3001/objects/people`; companies list: `http://localhost:3001/objects/companies`

## Defects fixed in T10

Found by the real integration and browser runs (T10-INITIAL-SOURCE-AUDIT, defects 1–3):

1. Outbound customer read selected composite fields directly instead of their ORM sub-columns, so every real outbound preview failed (server).
2. Link reconciliation tested only `null`, so an empty-string vendor identity kept a retryable push open after an explicit link (server).
3. Customer table status cell squeezed the conflict reason beside the badge (app 0.1.120).

Found by the source audit (§5.4) and fixed before the runs: the Mock vendor document was read-modify-write without compare-and-set, so concurrent writers could lose updates; every mutating Mock request now takes `acquireMockVendorStateLock` last (server lock util).

## Notes for the architect (not blockers)

- The accepted T09 gap-closure scripts rewrite connection audit metadata (`updatedAt`, `financialSettings.updatedAt`, `priceTierMappingRevision`) when they restore tier mappings. Recommendation: have the T09 harness restore the original revision values, or exclude these audit fields from the preservation digest.
- Live Asan writes stay prohibited; flags were restored to their prior values after every suite.
