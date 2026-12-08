# CRM-G040-T05-INTEGRATED-VERIFICATION — SUMMARY

**STATUS:** BLOCKED_PREFLIGHT — STOP_FOR_ARCHITECT_REVIEW  
**VERIFIED HEAD:** `76bc448b65bce0fc135fe80aa407bc1fe08d6645`  
**RUNTIME IMAGE (unchanged):** `twenty-dev/crm129:c444cb990a5fbfd1290508ef957d8de599e9ccae`  
**PREVIEW:** `http://glorious-aqua-whale.localhost:3001/` (Vite `127.0.0.1:3001` → API `:3002`; Stimulsoft `http://127.0.0.2:3001` preserved, HTTP 200)

## What ran

1. `git pull --ff-only` — HEAD matches expected tip.
2. Focused server / front allowlist / quotation tests — PASS (see `FOCUSED-TESTS.md`).
3. Typechecks — server PASS, quotation PASS, **front FAIL**.
4. Additive SDK `plan` on `dev-crm129` — **FAIL** (`INVALID_VIEW_DATA` label-identifier position).
5. SDK `--no-delete` apply — **NOT_RUN** (fail-closed per INTEGRATED-VERIFICATION.md).
6. Docker/server/worker rebuild and coordinated refresh — **NOT_RUN**.
7. Read-only SQL baseline — Price 381 / PriceList 2 digests **match T04**; revision seals sampled (`sql-baseline-digests.json`).

## Acceptance

| ID | Result |
| --- | --- |
| T05-01 | FAIL |
| T05-02 | NOT_RUN |
| T05-03 | NOT_RUN |
| T05-04 | NOT_RUN |
| T05-05 | NOT_RUN |
| T05-06 | NOT_RUN |
| T05-07 | NOT_RUN |
| T05-08 | NOT_RUN |
| T05-09 | PASS |
| T05-10 | NOT_RUN |

## Blockers (no product edits by verifier)

1. `EventRow.tsx:171` — `locale: currentWorkspaceMember.locale` is `string \| null` vs `locale?: string`.
2. `price-lists.view.ts` — label identifier `name` at position 1 while `code` occupies position 0; SDK plan rejects with `INVALID_VIEW_DATA`.

## Constraints honored

- No product source modifications; no correction loop; no new branch/DB/port/worktree.
- No SDK apply, no historical price/seal mutation, no live Asan, no T06.
- Existing Fast Dev / API / Stimulsoft left running on prior T04 image.
