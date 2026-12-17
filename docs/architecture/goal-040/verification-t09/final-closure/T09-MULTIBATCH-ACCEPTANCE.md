# T09 Multibatch Acceptance

## Preview paging 25+1

Mock catalog `totalKnown=33`. Nest `accounting-import-preview-items-page`:

- First page `pageSize=25` → 25 rows, `hasNextPage=true`
- Second page `pageSize=1` via cursor → 1 row

## UI / Vitest

Architect commits cover bounded multi-batch price preview, transfer lock through preview+confirm, canceled selection retention (`accounting-catalog-bulk-transfer.test.tsx` PASS).

Evidence: HTTP S09; Vitest bulk-transfer suite.
