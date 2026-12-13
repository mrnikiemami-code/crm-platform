# CRM-G040-T06-BOUNDED-FINAL-EXECUTION

- Required docs HEAD: `4c4bc56d21420f334153fbf998842304512ee094`
- Branch: `feat/crm129-g040-fast-dev`
- Instruction: `CURSOR-BOUNDED-EXECUTION.md`
- Preview kept: http://glorious-aqua-whale.localhost:3001

## Sequence executed

| Step | Command / action | Exit | Result |
| --- | --- | --- | --- |
| 1 | `assign-default-code.cjs` | 0 | `OWNER_APPROVED_CODE_ASSIGNED` → `IRR-DEFAULT` on `b2ab658c-…` (prices/invariants unchanged). Evidence: `../owner-approved-default-code/` |
| 2 | `readiness.cjs` | 0 | `PREFLIGHT_PASS_NOT_ACCEPTANCE` (11/11). Saved: `readiness-results.json`, `logs/readiness.log` |
| 3 | `capture-final-baseline.cjs` | 0 | `before.json` + PDF pre-refresh 35/36 (`raw/T06-15-pdf-pre-refresh.json`) |
| 4 | Host `nx build twenty-server --skip-nx-cache` + `docker cp dist/.` → server **and** worker; Vite touch/HMR | 0 | Host PDF/document/font-subset hashes match both containers. Image unchanged `twenty-dev/crm129:1c6346fb734…`. Logs under `logs/` |
| 5 | `verify-remaining.cjs` | 1 | Stopped at T06-15 same-build PDF byte stability (**FAIL**). No fixture writes. UI / import races **NOT RUN** |

## verify-remaining matrix (partial — fatal stop)

| Gate | Sub | Status |
| --- | --- | --- |
| T06-01 | post-refresh-runtime-match | PASS |
| T06-01 | typecheck-focused-specs | PASS |
| T06-10 | accepted-no-rerun | PASS |
| T06-15 | same-build-pdf-byte-stability | **FAIL** |

Stop artifact: `STOP-PDF-NONDETERMINISM.json`

- Same byteLength, different sha256 across two captures >1s apart on the same refreshed build (multiple seals).
- One historical seal remains `UNEXPECTED` / unavailable (`revisionId` `bc25a14d-…`).
- Strict stop before fixtures per harness; no repair loop; no product/tool edits.

## Not executed (blocked by PDF stop)

- Live CRM UI / price-list picker / pagination / RTL
- Owned mock import race harness (`owned-import-races.cjs`)
- Full-matrix concurrency review (explicitly blocked pending architect)
- Named-list SQL LIMIT and T06-10 (intentionally not repeated)

## Constraints honored

No product source edits, no Docker image rebuild, no SDK apply, no new branch/worktree/port/DB, no original-row SQL mutation, no acceptance claim, T07 not started.

**STOP_FOR_ARCHITECT_REVIEW**
