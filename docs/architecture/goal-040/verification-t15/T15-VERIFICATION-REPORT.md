# T15 verification — duplicate-send prevention, reconciliation evidence and actor attribution

Branch `feat/crm129-g040-fast-dev`, baseline `a4e9adf55fd` (owner T15 checkpoint), quotation app 0.1.134 on http://localhost:3001.
Evidence: `t15-acceptance-latest.json` and `t15-*.png` in this folder; harness `packages/twenty-apps/internal/quotation/scripts/verify-t15-acceptance.cjs`.
T13/T14 owner UAT remains deferred and is carried into R05.

## Changes in this round

- **Cross-destination guard (server, before any claim).** A quotation is refused on a connection when any other connection holds a non-cancelled send attempt for it — including retired connections and soft-deleted rows. A prior success returns `QUOTATION_EXPORTED_ELSEWHERE`; an uncertain attempt returns `QUOTATION_EXPORT_UNCERTAIN_ELSEWHERE`. Applied to both preview and send, so the review dialog explains it and nothing is claimed. Only a claim cancelled before dispatch proves nothing was sent; a second destination needs an explicit policy, never an inference.
- **Serialisation per quotation.** The Nest quotation lock is keyed by quotation (not connection), so two users or two destinations sending the same document wait their turn; reconciliation uses the same lock.
- **Original actor on every send.** A send requires a signed-in user (API keys and app tokens are refused). Before dispatch, a REQUESTED event with the user and workspace member is appended to the existing append-only audit (`accountingFinanceAccess`); without it nothing is sent. Completion (registered document or refusal code) is appended after dispatch.
- **Ledger cannot be reset through the record API.** New query hooks on `accountingSyncOperation`: only the Quotation application may create or update rows; delete, destroy, restore and merge are refused for everyone. Workspace "all objects" roles can no longer cancel an uncertain claim to re-enable a send.
- **Owner checkpoint fixes.** UI test updated for the needs-review tab; added service tests for a malformed registration response and for an acknowledged number the destination report omits (both stay in review, acknowledgement retained, no replay).

## Runtime results (isolated Mock connections X and Y)

| Scenario | Result |
| --- | --- |
| Six concurrent sends of one quotation: two sessions, double submit, X and Y, plus a limited user | one registration (500), one claim, one vendor write; others `ALREADY_SUCCEEDED` / `QUOTATION_EXPORTED_ELSEWHERE`; limited user `FORBIDDEN` |
| Timeout before commit | review required; counter unchanged; fault consumed; resend refused; report "not observed" does not permit replay |
| Commit then timeout (lost answer) | one committed document (501) carrying the exact operation marker; resend refused |
| Review on X used on Y; stale fingerprint | both refused as stale; no claim, no vendor write |
| Browser: bulk send with the first answer lost | warning shown, rest of the bulk held; server ledger `SUCCEEDED`; row appears as sent |
| Browser: double click on confirm | one dispatch |
| Browser: needs-review tab and reconciliation | no resend action; observation shows document 501 and equal amounts, no fiscal confirmation |
| Browser: another connection | already-registered document blocked at review with Persian reason |
| Retired X, replacement Y | uncertain and sent documents refused on Y (preview and send); history unchanged |
| Record API tampering (update, delete, destroy, forge claim; delete audit) | all refused by query hooks; claim unchanged |
| Audit | 14 requests, each REQUESTED then COMPLETED, all attributed to the original user and workspace member; registered evidence matches the ledger; reconciliation evidence `replayAllowed: false`, `fiscalConfirmed: false` |
| Owner data and quotation sequence (85) | unchanged; fixtures removed |

Focused tests: quotation app 158 (accounting services, Mock adapter, accounting UI); server dispatch + finance specs 37, ledger hook spec 2. App and server typechecks clean. One Fast Build (server only) with identical hashes on host, server and worker; `apply --no-delete`, follow-up plan "No changes". No live Asan calls. T16 not started.

Note for review: the needs-review tab shows the long timeout message in the document-number column, which wraps; layout only.
