# T01 — Credential handling

## What changed

- `verify-t01-draft-save-runtime.cjs` no longer embeds any password.
- Authorized operator session: `CRM129_AUTH_STATE` (Playwright storage, outside Git).
- Limited actor session: `CRM129_LIMITED_AUTH_STATE` (Playwright storage, outside Git).
- Evidence stores person/company **UUIDs only** and marks them as Dev workspace test fixtures (`workspace_aemygqnvl0yhlv0fg3qwjt525`). No customer display names in `t01-results.json`.

## Published password in Git history

Commit `672eaf31219` briefly contained a hardcoded limited-user password in the
verify script. Removing it from HEAD does **not** remove it from history.
Force-push / history rewrite is forbidden for this task.

## Rotation status

Shared Dev fixtures `pilot.*@local.test` are referenced by many historical
harnesses with the same local password. A workspace-wide password rotation
without coordinated harness updates would break the Fast Dev loop.

**Disposition:** rotation of shared `pilot.*@local.test` passwords is
**DEFERRED_TO_ARCHITECT** (needs explicit authorization + harness sweep).
T01 mitigates by deleting the secret from HEAD and requiring out-of-band
storage-state files for limited-actor tests.
