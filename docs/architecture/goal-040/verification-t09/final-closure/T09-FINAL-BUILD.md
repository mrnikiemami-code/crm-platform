# T09 Final Build

## Quotation app

- Version `0.1.116` INSTALLED
- SDK apply via repository CLI; client generation PASS
- Re-plan: no changes

## Server Fast Build

- `npx nx build twenty-server --skip-nx-cache`
- `docker cp` dist → `twenty-server-1` and `twenty-worker-1`
- Apply-service hash matched host/server/worker after refresh: `d5977dd5a8b5a91d`

## Runtime flags

- `FRONTEND_URL=http://localhost:3001`
- `IS_MULTIWORKSPACE_ENABLED=false`
- Mock outbound enabled via application variables for S11

## Re-verification

- HTTP suite re-run exit 0 (`T09_FINAL_CLOSURE_HTTP_OK`, stamp in `t09-final-closure-http-latest.json`)
- S11 outbound uses a fresh numeric-SKU fixture each run to avoid stale `ALREADY_SUCCEEDED` claims
