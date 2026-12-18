# T10 — Typecheck, Fast Build and deployment (§28, G64)

No Docker image rebuild, no container recreation, no new port, database or workspace.

## Typechecks and tests (final source)

| Step | Command (package directory) | Log | Exit | Result |
|---|---|---|---|---|
| Backend typecheck | `npx tsgo -p tsconfig.json --noEmit` (`packages/twenty-server`) | `logs/server-tsgo.log` | 0 | no errors |
| Frontend typecheck | `npx tsgo -p tsconfig.json --noEmit` (`packages/twenty-front`; not modified by T10, checked anyway) | `logs/front-tsgo.log` | 0 | no errors |
| Quotation app typecheck (front components + logic functions) | `npx tsc --noEmit -p tsconfig.json` (`packages/twenty-apps/internal/quotation`) | `logs/app-tsc.log` | 0 | no errors |
| Server Jest, quotation module | `npx jest src/modules/quotation --config=jest.config.mjs` | `logs/server-jest-quotation.log` | 0 | 60 suites, 643 tests passed, 0 skipped |
| App Vitest, default run | `npx vitest run` | `logs/app-vitest.log` | 0 | 95 files passed + 1 skipped file; 994 tests passed, 3 skipped |
| App Vitest, opt-in scale suite (the 3 skipped tests above) | `CRM129_SCALE=1 npx vitest run src/scale` | `logs/app-vitest-scale.log` | 0 | 2 files, 8 tests passed (includes the 100,000-row party snapshot contract) |
| Real production-path integration | `node scripts/verify-t10-party-integration.cjs` | `logs/integration-run-0.1.120.log` | 0 | 28/28 PASS |
| Browser acceptance (final, includes the W05 selection assertions) | `node scripts/verify-t10-party-browser.cjs` | `logs/browser-run-final.log` | 0 | 17/17 per viewport, both viewports |

The 3 tests skipped in the default Vitest run are not counted as PASS; they were executed separately with their opt-in flag and passed.

## Fast Build (server and worker)

Server source changed in T10: `accounting-party-apply.service.ts`, `accounting-party-outbound.service.ts`, `accounting-operation-dispatch.service.ts`, `utils/accounting-connection-lock.util.ts`.

Procedure (established Fast Build): `npx nx build twenty-server --skip-nx-cache` → `docker stop twenty-server-1 twenty-worker-1` → `docker cp packages/twenty-server/dist/. <container>:/app/packages/twenty-server/dist/` for both containers → `docker start` → wait for `/healthz` `ok`.

| Build | Log | Reason |
|---|---|---|
| 1 | `logs/build-twenty-server.log` | initial T10 server changes |
| 2 | `logs/build-twenty-server-2.log` | outbound composite sub-column select fix |
| 3 (deployed) | `logs/build-twenty-server-3.log` | apply-service empty-string identity fix |

All three ended `Successfully ran target build for project twenty-server`. The last server source edit (10:31:37) precedes build 3 (10:32:25); no server file changed afterwards (the 0.1.120 change is app-only).

Containers: `twenty-server-1` and `twenty-worker-1`, image `twenty-dev/crm129:1c6346fb7343d8ad154f70406e80f6c91628e97c` (unchanged), server healthy.

### Deployed artifact hashes (SHA-256, `logs/artifact-hashes.log`)

| Artifact (`dist/modules/quotation/…`) | Host = server = worker |
|---|---|
| `services/accounting-party-apply.service.js` | `2668ae75b5caaf011477c4bd7405af1628c88a114b619d02ec05a431f3a68b46` |
| `services/accounting-party-outbound.service.js` | `31e2d3c49c1aa23f8e4a215c529156e14676b702070467c6179e171b7f643e65` |
| `services/accounting-operation-dispatch.service.js` | `228d619494368b3e0208bc8020560b33dd307d9168f272ef42099a75a1b3858f` |
| `utils/accounting-connection-lock.util.js` | `15e729a75d4fbceae7ac4e4ebfbc207ce82ae699a5b9cc8f0b579e40a3f1d939` |

All four `match=True`.

## Quotation application

| Version | Change | Apply | Plan after apply |
|---|---|---|---|
| 0.1.119 | T10 app changes (adapter, import/outbound logic functions, services, settings section, record card) | `logs/sdk-apply-0.1.119.log`: 13 changes, API client generated, `✓ Synced` | `logs/sdk-plan-after-apply-0.1.119.log`: "No changes" |
| 0.1.120 (installed) | customer table status-cell layout fix (D05) | `logs/sdk-apply-0.1.120.log`: repository SDK CLI `yarn dev:cli -r dev-crm129 apply --no-delete`, API client generated, `✓ Synced (52 files)`, exit 0 | `logs/sdk-plan-after-apply-0.1.120.log`: "No changes", exit 0 |

The first 0.1.120 attempt used the published CLI (`yarn twenty`, `twenty-sdk` 2.42.0). That CLI synced the manifest but failed API client generation because it queries `applicationCoreGraphqlSchema`, which this server does not expose — the incompatibility already resolved in T09 by using the repository CLI. The deployment was redone with the repository CLI (row above), which generated the client and left a clean plan. The 15 logic functions it re-uploaded differ only in bundle checksum between the two CLIs; the final integration and browser suites ran after this apply.

Front-end delivery: the T10 UI lives in the quotation app front components (uploaded by the SDK apply above). `twenty-front` (Vite on `:3001`) is unchanged by T10.

## Runtime configuration

- `FRONTEND_URL=http://localhost:3001` and `IS_MULTIWORKSPACE_ENABLED=false` (read from `twenty-server-1`).
- Login, navigation, Person/Company deep links (`/object/person/<id>`, `/object/company/<id>`) and reloads are exercised by the browser suite on `localhost:3001` with an origin assertion on every navigation; the T09 localhost smoke re-run is in T10-REGRESSION-RESULTS.

## Critical re-runs on the final artifacts

Integration (28/28), browser (both viewports), T09 regression scripts and the preservation compare were all executed after the final 0.1.120 apply and the final server build.
