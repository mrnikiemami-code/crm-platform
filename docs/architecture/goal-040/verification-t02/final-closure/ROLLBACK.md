# T02 final closure — Rollback

1. Revert commits after architect tip `bd5f028…` if required (same-status refusal + harness + docs).
2. Redeploy previous image tag `twenty-dev/crm129:bd5f02890039002c42ef95024215358bf2aafeaf` (or earlier verified tag) via existing compose overlays only.
3. Re-apply previous lifecycle-panel checksum with `yarn dev:cli -r dev-crm129 apply --no-delete` if front rollback is required.
4. No migration was applied. Do not rewrite or delete sealed historical revisions; leave synthetic T02 rows or soft-delete only with authorization.
5. Intranet `:6080` untouched.
