# T09 Final Build

## Quotation app

- Version `0.1.117` INSTALLED (previous `0.1.116`). Change: outbound create now persists the accounting item link.
- SDK apply via the repository CLI; client generation PASS (`sdk-apply-0.1.117.log`).
- Re-plan: no changes (`sdk-plan-after-apply-0.1.117.log`).

## Server Fast Build

- `npx nx build twenty-server --skip-nx-cache` (`build-server-price-transfer.log`).
- `docker cp` of the dist file to `twenty-server-1` and `twenty-worker-1`, then restart. No Docker image rebuild.
- `accounting-price-draft-target.policy.js` SHA-256 prefix `7c600c023d9b350d`: host = server = worker.
- Earlier apply-service artifact `d5977dd5a8b5a91d` is unchanged by this task.
- Server `tsgo --noEmit`: exit 0. Jest quotation: 60 suites / 627 tests. Vitest quotation: 95 files / 973 tests
  (1 file and 3 tests skipped, not counted as passes).

## Runtime flags

- `FRONTEND_URL=http://localhost:3001`, `IS_MULTIWORKSPACE_ENABLED=false`.
- Mock outbound application variables are enabled by the P08 and S11 tests through the metadata mutation. This is a declared
  change; the values persist in the dev workspace.

## Re-verification on the final artifacts

- `verify-t09-price-transfer-acceptance.cjs`: P01–P10 PASS, run repeatedly with an identical catalog digest.
- `verify-t09-final-closure-http.cjs`: S01–S12 PASS (`http-run.log`).
- `verify-t09-localhost-smoke.cjs`: PASS (`localhost-smoke.log`).
