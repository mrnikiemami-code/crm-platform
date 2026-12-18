# T10 — Mock accounting durability (§17, G50–G52)

Storage reused: the T09 Mock durable document in `core."keyValuePair"` (`acct-mock-catalog:v1:<connectionId>`, per workspace and connection). No new storage was introduced.

Evidence class: **INTEGRATION** unless marked.

| Requirement | Method | Actual | Status |
|---|---|---|---|
| Create survives a fresh adapter instance | person created by `execute-party-push`, then a new HTTP request (new worker invocation, new adapter instance) reads the preview page | created remote visible with `IN_SYNC` (`visibleInIndependentRequest: true`) | PASS |
| Update survives a fresh adapter instance | UPDATE push, then independent preview/readback | new version `…-v1-u` read back (E01, G36/G37) | PASS |
| Stable remote identity | for a Mock connection the worker supplies a deterministic numeric fixture code derived from the durable operation id (`1000000000 + sha256(operationId)[0..7]`), so a replayed create cannot mint a second identity; the Mock adapter's own fallback assigns `max(existing integer ids, 100) + 1` instead of the old `mock-<n>`; never re-derived from list position | `1124691076` stable across E01→G36→G46 | PASS |
| Isolation by workspace and connection | preview of fixture connection F2 after writes on F | `isolatedConnectionRows 0` for F's customers; default connection KV `absent` before and after; RIAL mock KV md5 unchanged | PASS |
| Dataset binding change cannot expose another fixture | changed binding ⇒ preview fingerprint changes ⇒ `ACCOUNTING_PARTY_PREVIEW_STALE` | G26 | PASS |
| Concurrent writes to different customers | 2 parallel creates | both present (`1263438397`, `1050111076`) | PASS |
| Concurrent attempts for the same customer | 3 parallel executes | one vendor copy | PASS |
| Customer writes do not overwrite catalog/price state | catalog section md5 of the same document before/after concurrent customer writes | `catalogPreserved: true`; T09 price-transfer acceptance re-run (T10-REGRESSION-RESULTS) | PASS |
| Cross-worker behaviour | server and worker containers both execute logic functions against the same KV store; preview after execute runs in a separate invocation | covered by the independent-request checks above | PASS |
| No process-local arrays | adapter state is loaded from and saved to the KV document per request | source (`mock-adapter.ts` with durable store) — **STATIC** | PASS |

Owner Mock data was not reset or replaced: the browser suite appends fixture parties to the default connection's document only when absent-or-present is recorded first, removes exactly its fixture parties afterwards, and restores the prior state (`absent` → deleted again). Integration fixtures live on two dedicated Mock connections that are removed by id.

Mock contract corrections in T10: writable fields limited to the Asan customer contract; integer `PersonCode`-style ids; full-replacement update with carry-forward of absent writable values; stale split names cleared on rename (unit `accounting-party-outbound.service.test.ts`).
