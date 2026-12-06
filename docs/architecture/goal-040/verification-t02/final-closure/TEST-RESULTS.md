# T02 final closure — Test results

**Harness:** `packages/twenty-apps/internal/quotation/scripts/verify-t02-issuance-runtime.cjs`  
**Exit:** 0 — **14/14 PASS**  
**Tip:** `d919b2d4469dda132ffcf92025f476399ef70b03`  
**Image:** `twenty-dev/crm129:d919b2d4469dda132ffcf92025f476399ef70b03`  
**Issued fixture:** `QT-1405-000062` / `1f38efbd-ab25-4382-a7a0-cedbe6e4569a`  
**Machine evidence:** `t02-results.json`, `t02-issuance-ui.png`, `http-evidence.json`, `db-evidence.json`, `hash-evidence.json`, `runtime-identity.json`

| ID | Result | Proof |
|---|---|---|
| T02-01 | PASS | Actual Actions-tab lifecycle buttons → Nest transition |
| T02-02 | PASS | Number/version/issuedAt exact match header + seal |
| T02-03 | PASS | Complete snapshot including issuer identity |
| T02-04 | PASS | Independent canonicalize + SHA-256 |
| T02-05 | PASS | Synthetic person mutated; seal unchanged |
| T02-06 | PASS | Confirmed price row mutated; seal unchanged |
| T02-07 | PASS | Missing unit + missing issuer refused with rollback |
| T02-08 | PASS | Tampered total refused with rollback |
| T02-09 | PASS | GraphQL create → REVISION_IMMUTABLE; merge blocked |
| T02-10 | PASS | READY→READY → TRANSITION_NOT_ALLOWED; SENT keeps one seal |
| T02-11 | PASS | Limited actor issuance denied; DB unchanged |
| T02-12 | PASS | Every historical revision row digest preserved |
| T02-13 | PASS | Exact six-decimal ↔ micros for lines and header |
| T02-14 | PASS | Issued revision name/hash/history visible in UI |

## Targeted source tests

| Suite | Result |
|---|---|
| `quotation-revision.service.spec.ts` | PASS |
| `quotation-revision-write-guard.spec.ts` | PASS (incl. mergeMany hooks) |
| `quotation-ui.service.spec.ts` | PASS (incl. same-status refusal) |
| `tsgo` twenty-server / quotation app | PASS |

Prior `verification-t02/` evidence preserved unmodified.
