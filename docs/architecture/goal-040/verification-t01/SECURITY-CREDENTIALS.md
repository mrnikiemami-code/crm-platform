# T01 — Credential handling (final gate)

## Runtime auth (outside Git)

- Authorized operator: `CRM129_AUTH_STATE` (Playwright storage).
- Limited actor: `CRM129_LIMITED_AUTH_STATE` (Playwright storage).
- Synthetic fixtures: `CRM129_T01_TEST_PERSON_ID` / `CRM129_T01_TEST_COMPANY_ID`.
- Evidence stores UUIDs only; no customer display names; no passwords.

## Leaked credential liveness (no secret disclosed)

| Account | Probe | Status |
|---|---|---|
| `pilot.b@local.test` (historically published in `672eaf31219`) | `crm129-mint-user-token` login-token exchange | **ACTIVE** |

Password value is not recorded here. Playwright login and mint both succeeded in the final-gate environment.

## Rotation

Shared `pilot.*@local.test` passwords remain referenced by many historical harnesses.
**No rotation performed** in this gate (requires explicit architect/owner authorization + harness sweep).
History rewrite / force-push remains forbidden. Secret remains in Git history even after HEAD scrub.
