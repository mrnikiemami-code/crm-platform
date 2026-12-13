# CRM-G040-T06-TARGETED-RECHECK

- Required HEAD: `8d829fcbb3d630f2384b0282bb249d087d111442`
- Instruction: `CURSOR-T06-TARGETED-RECHECK.md`
- Preview: http://glorious-aqua-whale.localhost:3001
- No Import / Readiness / code assignment / SQL LIMIT / T06-10 rerun
- No runner product edits, no repair loop, no Docker rebuild, no SDK apply

## 1. PDF compression / renderer gates

| Check | Exit | Result |
| --- | --- | --- |
| `nx run twenty-server:typecheck --excludeTaskDependencies --skip-nx-cache` | 1 | **FAIL** — `stable-pdf-compression.util.ts(25,13)` TS7006 `chunk` implicit `any` |
| Jest `stable-pdf-compression.util.spec.ts` + `quotation-pdf.service.spec.ts` | 0 | **PASS** (7 tests) |
| Quotation app `yarn typecheck` | 0 | PASS |
| Quotation app `yarn test` | 1 | FAIL — 1 unrelated (`accounting-catalog-bulk-transfer`); 956 passed |
| Expanded `verify-sealed-pdf-stability.ts` spike | 0 | **PASS** |

## 2. Frontend / UI cancel path

| Action | Result |
| --- | --- |
| `yarn build` (quotation `twenty dev:build`) | PASS — 50 files |
| Overlay built `quotation-draft-form.front-component.mjs` into existing workspace local-storage (not SDK apply) | Host/local-storage hash `83d5ba8a…` |
| Vite probe | HTTP 200 |
| `verify-ui-cancel-recheck.cjs` | Exit 1 — UI **BLOCKED_EVIDENCE** (`.qd-form` timeout); import races reused PASS; T06-15 prior PDF FAIL retained |

Evidence dir: `../final-closure-ui-cancel-recheck/`

## 3. Backend refresh + historical PDF

**NOT PERFORMED.** Architect gate: spike **and** server typecheck must PASS. Typecheck failed; no `nx build twenty-server`, no docker cp, no `diagnose-pdf-full.cjs`.

## Constraints

Prior successful import / readiness / IRR-DEFAULT / SQL LIMIT / T06-10 evidence untouched. T07 not started.

**STOP_FOR_ARCHITECT_REVIEW**
