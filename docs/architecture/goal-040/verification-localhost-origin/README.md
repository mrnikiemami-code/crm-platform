# App-origin verification — Goal 040

Runs on the installed Dev artifact at `http://localhost:3002` (workspace
`glorious-aqua-whale`, schema `workspace_aemygqnvl0yhlv0fg3qwjt525`). Every press
is a real mouse press on the host document, because the settings app is a front
component that only receives host events through the boundary bridge.

## Files

- `verify.cjs` — the acceptance suite: origin/no-subdomain-hop, deep link, units
  create/edit/deactivate/reactivate/dismissals, rapid menu switching, reload
  persistence, taxes menu and single default, currency dialog and locked code,
  rounding create and row menu, session refresh, limited-member read-only.
- `login.cjs` — produces the authenticated storage states used by the suite.
- `probe-currency-cancel.cjs` — the focused probe that exposed the refusal
  handling defect (a refused save replaced the currency dossier with the load
  error block, so the edit control disappeared until reload).
- `run-{edge,chrome}.log`, `result-{msedge,chrome}.json` — the two browser runs.
- `app-build-currency-fix.log`, `app-apply-currency-fix.log` — the app-side
  rebuild and the sync to the running install (17 in place, 45 files).

## Result (2026-11-29)

| Browser | Assertions | Failed | Origin |
| --- | --- | --- | --- |
| Edge (`msedge`) | 81 | 0 | `http://localhost:3002` |
| Chrome (`chrome`) | 81 | 0 | `http://localhost:3002` |

```powershell
$env:CRM_CHANNEL='msedge'                      # or 'chrome'
$env:CRM_STATE="$env:TEMP\crm129-origin-admin-$env:CRM_CHANNEL.json"
$env:CRM_LIMITED_STATE="$env:TEMP\crm129-origin-auth-msedge.json"
node docs/architecture/goal-040/verification-localhost-origin/verify.cjs
```

The suite writes `result-<channel>.json` next to itself, plus a partial result if
it throws.
