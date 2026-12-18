# T10 — Retry and reconciliation safety (C01–C06, E07, E08, §14, §15)

Evidence class: **INTEGRATION** (production HTTP path, Mock fault injection through the Mock durable document's one-shot `faults` entry, SQL readbacks of the ledger) plus **UNIT** where noted.

Run: `integration/t10-party-integration-1797577952301.json`; re-executed 28/28 PASS on the final app 0.1.120 as `integration/t10-party-integration-1797581833673.json`.

| Case | Method | Expected | Actual | Gate | Status |
|---|---|---|---|---|---|
| C01 failure before remote mutation | `ACCOUNTING_OUTBOUND_ENABLED=false`, then preview + execute | refusal reported, no claim, no vendor change | preview `canExecute=false`, `blockedCode OUTBOUND_DISABLED`; execute `OUTBOUND_DISABLED`; vendor md5 unchanged; no ledger row; after re-enabling the same customer pushes (`1188127631`) | G55 | PASS |
| C01 pre-write worker refusal | server spec: worker refuses after durable claim, before vendor write | operation recorded as not sent and re-claimable | spec "records a pre-write worker refusal as not sent and lets the same operation be claimed again" | — | PASS (UNIT) |
| C02 / E07 remote commit then timeout | fault `createParty = COMMIT_THEN_TIMEOUT` | not success; vendor copy exactly once; replay blocked; reconciliation by explicit link | first `ACCOUNTING_PARTY_OUTCOME_UNCONFIRMED`; ledger `PARTY_CREATE:MANUAL_EXPORT_REQUIRED:RECONCILIATION_REQUIRED`; fault consumed; retry `ACCOUNTING_PARTY_REPLAY_BLOCKED`; preview shows `openOperation MANUAL_EXPORT_REQUIRED`; after explicit link `PARTY_CREATE:CANCELLED:RECONCILED_BY_LINK`, vendor copies 1, linked `1036425303` | G44, G48 | PASS |
| C03 / E08 remote success, local link failure | retired link tombstone holding the deterministic link id for the vendor code the Mock will assign; real Mock create | not success; durable non-replayable state | first `ACCOUNTING_PARTY_OUTCOME_UNCONFIRMED`; vendor record `1116205412` exists once; ledger `PARTY_CREATE:MANUAL_EXPORT_REQUIRED:ACCOUNTING_PARTY_IDENTITY_CONFLICT`; retry `ACCOUNTING_PARTY_REPLAY_BLOCKED`; tombstone untouched | G49, G23 | PASS |
| C04 stale remote version | remote changed after preview | refused, new preview required | `CONFLICT_REMOTE_CHANGED` | G47 | PASS |
| C04 stale preview / binding | CRM changed after preview; dataset binding changed | refused | `ACCOUNTING_PARTY_PREVIEW_STALE` (both) | G47, G26 | PASS |
| C05 repeated identical success | execute again with the same fingerprint | canonical already-completed result | `alreadyCompleted` with the original operation id | G46 | PASS |
| C06 uncertain identity | no guess from name/code/count/last-created | readback requires positive-integer id, type, profile identity; otherwise `OUTCOME_UNCONFIRMED` | E07/E08 above; link to non-numeric identity refused (`ACCOUNTING_PARTY_REMOTE_ID_INVALID`, spec) | G41 | PASS |

Durability contract (§14): the claim (`payloadFingerprint`, `payloadSnapshot`, `correlationId`, connection, customer id/type, mode, remote target, reviewed version, dataset binding, adapter) is inserted in its own short transaction and committed before dispatch; the original actor is stamped on the ledger and link (`actor 027d9706-…`, G43). The frontend never changes operation state; reconciliation is the existing explicit link workflow (no T15 UI).
