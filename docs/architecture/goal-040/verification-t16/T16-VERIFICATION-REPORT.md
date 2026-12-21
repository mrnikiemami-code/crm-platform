# T16 verification — connection security, revocation, workspace isolation and fixture replay

Branch `feat/crm129-g040-fast-dev`, baseline `7630a17e2a2` (owner T16 source checkpoint) plus the owner's R05 preflight/VAT patch `59fc0c6f157`, quotation app 0.1.135 on http://localhost:3001.
Evidence: `t16-acceptance-latest.json`, `t16-*.png` and `r05-*.png` in this folder; harness `packages/twenty-apps/internal/quotation/scripts/verify-t16-acceptance.cjs`.
`ASAN_APPROVED_READ_ENABLED` is OFF (empty) in the owner workspace. No vendor credentials were set and no call left the machine. T13/T14/T15 owner UAT remains deferred into R05.

## Review of the owner checkpoint

- **Scope before cache.** Real reads need all of: the kill switch exactly `'true'` in the calling workspace, an active Asan connection with approved transport, a binding that matches the connection id, base URL and a public IPv4 pin, a UUIDv4 generation, a positive remote user equal to the connection's, and a dataset equal to the record's bound dataset. The read scope hashes all of them. Snapshot keys include the scope, and mapping refuses with `ASAN_READ_APPROVAL_REQUIRED` before any cache lookup, so a revoked or rotated generation never reads an older snapshot.
- **Kill switch is workspace-scoped.** It is an application variable of the installed app, so it is stored per workspace; only one row exists and it is empty.
- **Rebind guard (server).** Changing the dataset of a bound connection, or binding a connection whose item/party links or sync operations carry history (including soft-deleted rows), returns `ACCOUNTING_DATASET_REBIND_REQUIRED`.
- **Writes.** `asan-http-adapter` sends writes only through the injected writer. The only writer is the fixture writer (five routes, scope check, then claim before the request); the production Asan write transport stays unwired and the registry marks Asan read-only.

## Changes in this round

- **TLS test seam.** `createApprovedAsanReadTransport` accepts an optional request function and a shorter deadline. The seam receives the exact production options. The deadline can only shrink. Nothing in the seam can change the pin, SNI or certificate validation.
- **TLS evidence** (`asan-approved-transport-tls.test.ts`, local test CA in `__tests__/fixtures/tls`, CA key discarded). Against a real loopback HTTPS server:
  - Production options are used unchanged: pinned IPv4 `93.184.216.34`:443, SNI set to the approved host, `rejectUnauthorized`, no agent and no custom CA. The server receives only the allowed headers.
  - Wrong-host and untrusted certificates are refused.
  - A 302 is not followed; the server sees exactly one request.
  - The deadline covers the response stream as well as the headers.
  - The byte ceiling holds for both streamed and declared lengths, and compressed responses are refused.
  - A wrong host, route, body, method or header opens no socket.
- **Fixture writer.** A parity test derives the adapter's write routes from its source and the guide inventory and requires them to equal the five fixture routes (all POST). A replay test races two actors, then tries after rotation and on another destination; exactly one fixture call is made.
- **Connection boundary tests.**
  - The switch takes effect only for exactly `'true'`.
  - Every binding mismatch yields no scope.
  - Rotating the generation, pin or dataset changes the scope.
  - Without approval, `testConnection` reports unreachable, reads return `ASAN_TRANSPORT_UNAVAILABLE`, and fetch is never called.
- **Messages and layout.**
  - The connection form now says saving a connection grants neither real reads nor document sends.
  - The http alert says no read or send will use that address.
  - In the needs-review tab, the send-status reason is stacked under its badge inside one block. Front-component hosts lay cell children out in a row and do not apply a column direction set on the cell.
- Owner test fix: typed header fixtures replace a cast that failed typecheck.
- **R05 patch (owner, included in this build).** Typecheck and tests pass with it. Added a UI test: an Asan destination blocked on transport approval is named "آسان واقعی", the dialog points to the test connection, and nothing is sent.

## R05 discounted VAT and rounding (runtime, isolated Mock fixture)

Two issued fixture quotations carry the owner's exact example under `TAX_1000` (6% tax + 4% duty): 7,800,000 with a 5% line discount and 620,000 with a 10% line discount.

- **1-rial rounding (QT-1405-000087).**
  - The preview is READY. Line discount and net are 390,000 / 7,410,000 and 62,000 / 558,000; the totals are 8,764,800 payable, 796,800 tax and duty, and 452,000 discount; the amounts reconcile.
  - In the browser, the review names the destination as the test accounting connection, shows "برابر با پیش‌فاکتور", and sending registers Mock document 500. The ledger has one `SUCCEEDED` operation.
- **1000-rial rounding (QT-1405-000088).**
  - The preview is refused with `DOCUMENT_ROUNDING_NOT_TRANSFERABLE`: total 8,764,000, before rounding 8,764,800, adjustment −800. A forced execute is refused with the same code, and no claim is created.
  - In the browser, the review shows "اختلاف رند کردن", the pre-rounding amount and the Persian guidance, and offers no send action.

The sealed documents were not altered, and no fiscal row was invented. Screenshots: `r05-rounding-blocked-preflight.png`, `r05-exact-preflight.png`, `r05-exact-sent.png`.

## Runtime results (9/9 PASS on :3001, isolated fixture connections)

| Scenario | Result |
| --- | --- |
| Kill switch | one row, owner workspace, empty (OFF); other variables unchanged by digest |
| Asan connection saved and bound, no approval | connection test reports "secure approved route unavailable"; items/parties `ASAN_READ_APPROVAL_REQUIRED`; customer finance `ASAN_TRANSPORT_UNAVAILABLE`; **0 sockets** on a listener the worker can reach |
| Original-user audit | finance REQUESTED then COMPLETED, attributed to pilot.a and its workspace member |
| Rebind | other dataset, other remote user, second connection over existing history: `ACCOUNTING_DATASET_REBIND_REQUIRED`; same dataset OK |
| Limited role | save, bind, deactivate, test, items, parties, finance all refused |
| Fixture writer over the durable ledger (insert-once on the sync operation id, concurrent sessions) | one acquisition, one fixture invocation; rotation, new generation and other destination refused |
| Retired binding | reads `CONNECTION_INACTIVE`; finance refused |
| Documents needs-review tab, 1440 and 1280 | badge and reason stacked inside the status cell, no overlap, number column "—" |
| Connection form | new warning shown; no "insecure transport approved" or "reads enabled" wording |
| R05 discounted VAT, 1-rial vs 1000-rial rounding | exact document sent once to Mock; rounded document refused at preview and execute, never claimed |
| Owner data, counters, sequence (85) | unchanged by digest; fixtures removed |

Focused tests: quotation app 587 (accounting domain incl. Asan TLS/transport/fixture writer and discounted VAT preview, money, connection service, accounting UI). App typecheck clean. Server unchanged in T16 (no server Fast Build needed; deployed T15 server matches source). One version bump to 0.1.135, `apply --no-delete`, follow-up plan "No changes".

## External gates and limitations

- **Credential and session rotation: BLOCKED_EXTERNAL / NOT_RUN_EXTERNAL.** It needs vendor credentials and an owner-run rotation on the Asan side. Owner secrets were not read, exposed or revoked. The owner workspace's existing tunnel token and read-binding variables are set and were left untouched (values not printed). Prerequisite for T18/T19: the owner supplies approved credentials and a rotation window, then reruns the generation-change checks against the real binding.
- The race tests here (in-memory claims and the durable ledger insert-once) are not the T17 race matrix.
- TLS evidence uses a local test CA; the real Asan certificate chain is not exercised.
- Two-session coverage is limited to the fixture claim race; full multi-session matrices belong to T17.
- In the browser runs the owner's default Mock connection is redirected to the isolated fixture, so the review shows the owner connection's name with the Mock kind. The live-Asan blocked message is proven by the UI test, not in the browser, because no Asan destination may be approved.
- R05 owner UAT is still open; this is technical verification only.
