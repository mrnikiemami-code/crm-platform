# T01 — Rollback

1. Revert the T01 commit on `feat/crm129-g040-fast-dev`
   (restore allow-list + draft-form save path).
2. From `packages/twenty-apps/internal/quotation`:
   `yarn dev:cli -r dev-crm129 apply --no-delete`
   so the previous front-component checksum is restored.
3. Vite HMR on `:3001` picks up the host allow-list revert.
4. No DB migration was applied; created T01 draft rows may remain
   as ordinary DRAFT quotations and can be left or soft-deleted by
   an authorized operator. Do not bulk-delete operational data.

Intranet `:6080` and Docker image were not changed.
