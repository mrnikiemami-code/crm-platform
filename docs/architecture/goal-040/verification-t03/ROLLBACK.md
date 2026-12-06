# T03 — Rollback

1. Redeploy previous verified image `twenty-dev/crm129:d919b2d4469dda132ffcf92025f476399ef70b03` via the same compose overlays (`docker-compose.crm129-dev-image.yml` + siblings) with `CRM129_DEV_IMAGE` set.
2. Do not run database migrations or Intranet compose.
3. Synthetic T03 quotations remain in Dev workspace; delete by id if cleanup is required (no seal rewrite).
4. Restore CRM Vite on `:3001` only; do not touch Intranet `:6080`.
