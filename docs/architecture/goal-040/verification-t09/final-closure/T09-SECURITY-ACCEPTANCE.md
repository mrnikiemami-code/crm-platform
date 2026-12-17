# T09 Security Acceptance

- Hardcoded DB password removed from `verify-t09-pg-atomicity.cjs` (uses `db-connection.cjs`); credential rotated earlier outside repo.
- Limited-role apply refused (S07).
- Unauthorized API refused (S08).
- Missing draft price transfer refused (S06).
- Published-version mutation path refused / stale publication covered by architect unit tests.
- Cross-workspace injection ignored by Nest auth context (prior T08 close evidence retained).
- No secrets printed in evidence logs.
