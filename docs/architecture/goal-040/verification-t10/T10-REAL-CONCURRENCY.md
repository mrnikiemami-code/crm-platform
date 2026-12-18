# T10 — Real concurrency (E06, G30, G31, G45, G52)

Evidence class: **INTEGRATION** — independent concurrent authenticated HTTP requests (`Promise.all`) against the running server and worker; PostgreSQL advisory locks are real; results read back with SQL and from the Mock durable document. Lock order: T10-ARCHITECTURE-MATRIX §16.

Run: `integration/t10-party-integration-1797577952301.json`; re-executed 28/28 PASS on the final app 0.1.120 as `integration/t10-party-integration-1797581833673.json`.

| Scenario | Requests | Expected | Actual | Gate | Status |
|---|---|---|---|---|---|
| Same inbound remote customer | 4 × `apply-parties createNew` for one remote | exactly one customer and one link | `CREATED_CUSTOMER` × 1, `REFUSED:ACCOUNTING_PARTY_PLAN_STALE` × 3; `count(nationalCode)=1`; one link | G30 | PASS |
| Two inbound candidates claiming one CRM record | 2 × explicit link of different remotes to the same Person | one link, other refused | `LINKED`, `REFUSED:REVERSE_LINK_CONFLICT`; one live link | G31 | PASS |
| Inbound link vs outbound create for the same customer | outbound execute ‖ inbound explicit link | exactly one side wins; one live mapping; vendor writes consistent | winner `OUTBOUND` (`PARTY_CREATE:SUCCEEDED`), loser `NATIONAL_CODE_CONFLICT`, `activeLinks 1` | G31 | PASS |
| Outbound CREATE for the same CRM customer | 3 × execute with the same fingerprint | one vendor customer, others already-completed/blocked | `OK`, `ALREADY`, `ALREADY`; one vendor copy; one link | G45, G46 | PASS |
| Concurrent writes to distinct Mock customers | 2 × create for different customers | both persisted, nothing lost | vendor ids `1263438397`, `1050111076` both present; catalog section of the Mock document unchanged (`catalogPreserved: true`) | G52 | PASS |
| Customer operation vs connection retirement | execute push ‖ `accounting-connection-deactivate` | either committed before retirement (1 vendor copy + 1 link) or refused with nothing written | push `CONNECTION_INACTIVE`, connection retired, `remoteCount 0`, `linkCount 0`; later preview `CONNECTION_INACTIVE` | G26 | PASS |

Why the distinct-customer case is safe: the Mock state is one key-value document without compare-and-set; T10 serialises every mutating Mock request with `acquireMockVendorStateLock`, always the last lock taken, so there is no inversion with customer/identity locks.

Unit tests with mocked locks (`accounting-operation-dispatch.service.spec.ts` lock-order assertions) are supporting evidence only and are not counted as concurrency proof.
