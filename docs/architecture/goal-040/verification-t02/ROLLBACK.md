# T02 — Rollback

1. Revert the T02 commit on `feat/crm129-g040-fast-dev`
   (Nest readback assert, revision object comments, seal fixture,
   verify harness, docs).
2. No SDK apply was required for T02 metadata (comments only;
   `apply` would be a no-op for field nullability).
3. No DB migration was applied. Issued revisions created during
   verification (`QT-1405-000057`…`000059` and any earlier exercise rows)
   are ordinary sealed history — leave them or soft-delete only with
   an authorized operator. Do **not** rewrite or bulk-delete seals.
4. Vite on `:3001` needs no special rollback beyond source revert + HMR.
5. Running Docker image was not rebuilt; Intranet `:6080` untouched.

Intranet and live Asan were not changed.
