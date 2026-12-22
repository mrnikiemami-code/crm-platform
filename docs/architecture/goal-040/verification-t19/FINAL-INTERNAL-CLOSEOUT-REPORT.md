# Final internal closeout — report

**Status: `INTERNAL_COMPLETE_WAITING_FOR_REAL_ASAN`**

Every internal engineering gate is closed with evidence. What remains is owner acceptance (R02, R05, R06/G0) and work that needs a real Asan destination, credential, accountant or licence (T19 G1, T20 G2, R07/A20, vendor credential rotation, F05b). Nothing here is owner acceptance, G1/G2 authorization or production approval. No T21.

| | |
|---|---|
| Handoff | `FINAL-INTERNAL-CLOSEOUT-HANDOFF.md` at `676b3f9720250c09ae397e73694bcb7fefed92a9` |
| Branch | `feat/crm129-g040-fast-dev` (same branch, DB, containers, ports, workspace) |
| Installed | quotation **0.1.140** (one increment from 0.1.139), applied with `apply --no-delete`; metadata plan "No changes" |
| Server | unchanged — no server Fast Build, no Docker image |
| Dev | http://localhost:3001 → 200; API :3002 `/healthz` → 200 |
| Real Asan requests | **0**. Outbound flags OFF; T19 preflight `PREFLIGHT_OFF`, all nine `ASAN_*` approval values decrypt to 0 bytes |
| Ledger | `final-closeout/final-internal-ledger.json` (machine-readable, redacted) |

## 1. Ledger reconciliation

The 20 tasks, R01–R07, P01–P15, F01–F07, U01–U05, A01–A20 and G0/G1/G2 are reconciled in `final-closeout/final-internal-ledger.json`. Each row is classified as one of:

- **VERIFIED:** technically verified with evidence.
- **DONE_HERE:** an internal action completed in this assignment.
- **EXTERNAL:** needs a real destination, credential, accountant or licence.
- **OWNER:** needs owner UAT or a business decision.

`internalOpen` is empty, and no internal FAIL or NOT_RUN remains untracked.

Corrections to the roadmap ledger:

- **T18 row:** its "Open: P07, P09" text was stale. It now says P07 (Dev pilot rotation) and P09 (7/7) were verified in their internal scope at the T18 closeout. Rotation of the exposed vendor-side credential remains EXTERNAL (G-6) and is kept separate from the Dev rotation.
- **T19:** `NOT_STARTED` was replaced by `BLOCKED_T19_EXTERNAL`.
- **T06:** the row now records that UI residuals 1–5 and the missing race orderings were proven here, with R02 still pending.
- **T07:** P09 is recorded as TECH_VERIFIED; architect and owner acceptance are still open.

Earlier evidence is reused at its demonstrated scope and not rerun:

- P07 rotation and P09 7/7;
- the earlier A18 7/7 grid proof;
- T18 11/11;
- the T19 OFF-mode run with 12 refusals;
- T06-12 base-price and soft-delete orderings (T18-08).

Historical evidence files are unchanged. The earlier A18 deferral (`DEFERRED_TO_R07`) is kept as history and superseded by the result in section 2.

## 2. A18 — server-side whole-result status filter

### Items (receive grid)

The item grid's status filter used to apply only to the rows of the visible page. Filtering now happens on the server, over the complete stored snapshot, after the canonical mapping and link decisions and combined with search, before pagination. Specifically:

- **Request:** `accounting-import-preview-items-page` accepts `statusFilter` (`NEEDS_ACTION`, `DUPLICATE`, `UNLINKED`; `ALL` or absent means no filter). Any other value returns `INVALID_INPUT`.
- **Echo:** the response echoes the filter it applied, and the grid refuses to display a response whose echo does not match.
- **Cursors:** they are scoped to snapshot, search and filter. A cursor from another filter, search or snapshot restarts at the first matching row instead of skipping rows.
- **CRM lookups:** only rows whose status depends on the CRM are looked up, in bounded batches. Rows the snapshot already settles cost nothing.
- **Partial results are refused:** a remotely paged source, an incomplete snapshot or an exhausted API budget is refused in Persian (`STATUS_FILTER_UNAVAILABLE`). A partial count is never labelled as global.
- **UI state:** a filter or search change starts at page 1 and drops a selection that is no longer shown. Late responses are ignored. The empty state names the filter and the search.
- **Transfer-all is unchanged:** it walks the full dataset without the filter. Its dialog still counts 1,000 eligible and 1,500 needing review with a filter active, and cancelling writes nothing.

Evidence: `final-closeout/a18-global-status-filter-1797904611520.json`, **10/10 PASS** in the :3001 browser. It reuses the 2,500-row reference: 1,000 LINK_SUGGESTED, 1 LINK_AMBIGUOUS and 1,499 CREATE. Phase B adds tagged in-sync, stale and duplicate rows through the authorized apply. Expected ids are computed from the fixture definition.

- **Phase A:** the only NEEDS_ACTION row is on page 41 of the unfiltered grid and is found on page 1. DUPLICATE is empty with the Persian empty state. Clearing the filter returns to 2,500 rows.
- **Phase B:** exact ordered id sets across noncontiguous pages were matched for every filter:
  - NEEDS_ACTION: 7 rows.
  - DUPLICATE: 4 rows.
  - UNLINKED: 2,500 rows.
  - ALL: 2,502 rows.

  Numbered pages, jump to page 50, last page, a page number beyond the end, search, the empty combination and cursor restarts all passed.
- **Refusals:**
  - invalid status or type: `INVALID_INPUT`;
  - limited user: refused;
  - connection from another workspace: refused;
  - stale cursor or stale numbered page after a rebuild: restarts and does not skip.
- **Browser:** filter buttons send `statusFilter` to the server (ALL 31, NEEDS_ACTION 6, DUPLICATE 7, UNLINKED 7 requests). During rapid changes only the last choice paints the grid. Page select-all stays page-local, and a hidden selection is cleared.
- **Resources:**
  - Network: 54 requests; the largest response is 65,472 bytes and the total is about 1.67 MB.
  - Browser: heap about 256 MB and 1,437 DOM nodes.
  - Prior A18 evidence for comparison: 39 requests, 65,551 bytes, 235 MB and 1,369 nodes.
- **Timing (p50/p95, 25-row pages):**

  | Filter | p50 | p95 |
  |---|---|---|
  | NEEDS_ACTION | 544 ms | 638 ms |
  | ALL | 175 ms | 257 ms |
  | UNLINKED | 245 ms | 297 ms |
  | DUPLICATE | 200 ms | 220 ms |

  For NEEDS_ACTION the server reports 353 ms of CRM lookup out of 413 ms total. These are measurements, not an SLA.

### Customers (receive grid) — audit correction

An earlier note in this assignment said the customer grid had no status filter. **That was wrong.** It had the same page-local filter (همه, اشخاص, شرکت‌ها, نیازمند انتخاب, دارای تعارض, شناسهٔ تکراری, وصل‌شده). It was corrected on the same shared snapshot path, keeping its existing customer decisions and labels:

- `party-status-filter.ts` holds the customer predicates. Duplicate identifiers, shared mobiles, missing kind and unlinked rows are settled from the snapshot; the remaining rows are classified through the existing batched identity lookup (`enrichPartyRows`).
- **Too-broad refusal:** a CRM-dependent filter (نیازمند انتخاب, دارای تعارض, وصل‌شده) that would need to classify more than **500** customers in one request is refused in Persian with `STATUS_FILTER_TOO_BROAD`. The message asks the user to narrow by search or choose «همه». This keeps one request inside the 500-calls-per-minute application API budget and avoids a partial list. Snapshot-settled filters (types, duplicates) have no cap.
- **Echo and refusals:** the same contract as items. The response echoes the filter, and a remotely paged or incomplete source returns `STATUS_FILTER_UNAVAILABLE`. An item filter sent to the customer action returns `INVALID_INPUT`.
- **UI state:** page 1 on change, late responses ignored, hidden selection dropped. Search now keeps the filter; previously a search reset it to «همه». Transfer-all is unchanged and does not apply the filter.

Evidence: `final-closeout/customer-status-filter-1797906227553.json`, **8/8 PASS**. The compact multipage fixture has 130 customers, classified against the real CRM. The cases are:

- two with no kind;
- two sharing an economic code;
- two sharing a mobile;
- one name clash with a tagged CRM company;
- three linked through the authorized `apply-parties`, one of them made stale.

Results:

- **Exact sets:** the per-row classification and the exact ordered sets match the independent reference:
  - PERSON: 84 rows.
  - COMPANY: 44 rows.
  - DUPLICATE: 2 rows.
  - LINKED: 3 rows.
  - CONFLICT: 7 rows, at unfiltered positions 8, 21, 41, 52, 78, 92 and 111.
  - NEEDS_PICK: 125 rows.
- **Paging:** numbered pages, a page beyond the end, search, the empty combination and cross-filter cursor restarts all pass.
- **Refusals:** invalid status or type and an item filter return `INVALID_INPUT`; the limited user gets `FORBIDDEN`; a connection from another workspace gets `CONNECTION_NOT_FOUND`. No refusal carries rows.
- **Browser at :3001:**
  - CONFLICT shows "نمایش 1 تا 7 از 7 رکورد".
  - PERSON pages through to "76 تا 84 از 84"; switching filter returns to page 1.
  - The empty-state text names both filter and search, and clearing both returns to 130.
  - The hidden selection is dropped, and only the last rapid choice paints the grid.
  - Largest response 10,802 bytes; 1,376 DOM nodes; heap about 297 MB, most of it the Twenty page itself.
- **650 customers:** نیازمند انتخاب and دارای تعارض are refused in Persian on the server and in the browser, with no partial rows. شناسهٔ تکراری still covers the whole list, and a search narrows the CRM work back under the cap.
- **Timing (p50/p95):**

  | Filter | p50 | p95 |
  |---|---|---|
  | ALL | 171 ms | 235 ms |
  | PERSON | 170 ms | 185 ms |
  | CONFLICT | 255 ms | 270 ms |
  | NEEDS_PICK | 237 ms | 245 ms |
  | LINKED | 167 ms | 174 ms |

  Responses are 10.7 KB or smaller.

## 3. T06 residuals 1–5 and the missing T06-12 orderings

Evidence: `final-closeout/t06-residuals-1797905231908.json`, **5/5 PASS** on 0.1.140. It uses an isolated fixture, the existing draft form and picker, and the TAX_1000 example.

1. **360px RTL:** the form is 324px wide in a 360px viewport with no overflow, and the price-list select is reachable.
2. **Mapped-price suggestion:** the Persian suggestion (پیشنهادی) is shown and applied only after explicit confirmation; nothing is applied or repriced silently.
3. **Unavailable or stale list:** confirmation is disabled with a Persian reason. Issuing on a deactivated list returns `PRICE_PROVENANCE_INVALID` with «فهرست یا قیمت معتبر نیست؛ فهرست را دوباره انتخاب کنید.» and creates 0 revisions; cancelling keeps the draft.
4. **Same-session draft-to-issue:** after an explicit list transition, the draft is issued in the same browser session, and the UI, HTTP request, persisted draft and sealed revision carry the same vector:
   - net 7,968,000; discount 452,000; duty 318,720; tax 796,800; total 8,764,800;
   - both lines carry the selected list id;
   - status READY_TO_SEND; the PDF is 14,115 bytes; no live export.
5. **Filtered picker second page:** 100 + 30 = 130 options, exact, with no duplicates. One superseded unfiltered append is discarded.
   - **Defect found and fixed:** the picker stopped at 100 options. Its scroll handler read scroll geometry from the sandbox's mirror element, which has no scroll position. It now reads the geometry forwarded with the event (`utils/read-scroll-geometry.ts`; `catalog-item-combobox.tsx`, `searchable-combobox.tsx`).

The T06-12 orderings were proven here only where earlier evidence lacked them. Evidence: `final-closeout/t06-race-orderings-1797903948053.json`, **5/5 PASS**. The lock is shared for issue and exclusive for catalog writes.

| Ordering | Result |
|---|---|
| Issue, then base-price change | both OK; the seal keeps the old price |
| Issue, then soft delete | both OK; one seal |
| Restore, then issue | OK |
| Issue, then restore | issue refused with `PRICE_PROVENANCE_INVALID` and a Persian message, 0 seals; retry OK |

The base-price and soft-delete-first orderings were already proven by T18-08 and were not repeated. The quotation sequence was restored to 85 after both runs.

## 3a. T19 offline verifier

`scripts/verify-t19-asan-gate.cjs` now:

- **Aborts on the first anomaly, before any further request.** That covers an unexpected success, any returned row, an unknown or missing refusal code, a malformed body, or a request error. It reports only the redacted shape (status `ABORTED_UNEXPECTED_RESPONSE`).
- **Revalidates OFF state and identity at every step.** The OFF state and the same resolved workspace and application are checked before minting, before each preview request and after the run. Activation or drift stops before the next HTTP call, and on a partial or aborted run no evidence is written.

Stub tests: `node --test scripts/verify-t19-asan-gate.test.cjs` gives **30/30**. That is the earlier 20 plus coverage for:

- the one-request stop, across seven unexpected response shapes and a request error;
- approval appearing before the mint or between requests;
- workspace or application drift;
- approval appearing after the last request.

The tests use no network and no credentials. As the handoff instructed, the Dev OFF-mode exercise was not rerun.

The encrypted-envelope length check is a structural check of the `enc:v2` layout, not independent cryptographic authentication. It is defence in depth; the exclusive OFF-mode operator window and the server gates remain the authority.

## 4. Verification and delivery

- **Static checks:**
  - `tsgo --noEmit` is clean for `tsconfig.json` and `tsconfig.spec.json`.
  - Vitest: 1,098 passed and 3 skipped across 111 files. New tests: item and customer status filters at service and component level, picker paging and scroll geometry.
  - oxlint reports `jest/no-standalone-expect` on `waitFor(() => expect(...))` in the new component tests. The same rule already fails across this app's committed Vitest component tests (30 errors), so it is an existing mismatch between the lint config and Vitest, not a new defect.
- **Build:** one app version (0.1.140), built and applied with `yarn dev:cli -r dev-crm129 apply --no-delete`. It was applied **four times** during the assignment as fixes landed; the last apply carries the customer filter. After each apply the plan reported "No changes", and there were no destructive operations. The server is unchanged.
- **Code paths:** the A18 item and T06 runs were made on earlier applies of 0.1.140. The final customer-filter change touches only the customer path (party predicates, the party page loader and action, the customer section) and widens a payload type; item and quotation-form code is unchanged by it.
- **Fixtures and preservation:**
  - Every fixture was tagged and created through authorized actions or tag-scoped inserts, then removed. A final query finds no tagged connections, items, people, companies or price lists, and no Mock state without a connection.
  - Owner digests were unchanged in every run: people, companies, links, items, prices, connections, operations, quotations and revisions, the quotation counter, and app variables. The owner default connection `0f547f61-…` was never written; grid reads were redirected to the fixture in the browser only.
  - Orphan timeline rows from each run were removed (0 left).
- **Attempt history (all files kept):**
  - **A18:**
    - `…1797903276061` (8/10): harness bugs — a rename leaked between checks and check 09 crashed.
    - `…1797903968876` (10/10): rejected as proof because the harness matched the wrong action name, so `filtersSent` was empty. The assertion was then made mandatory.
    - `…1797904611520` (10/10): final.
    - `a18g-budget-exhausted-refusal-0.1.140-pre-fix.png`: an earlier 0.1.140 build looked up every row in the CRM and correctly refused once the API budget ran out. It was fixed to look up only rows whose status depends on the CRM.
  - **T06:**
    - `…068044`: the harness compared decimal text against micros, and the picker defect showed.
    - `…221074`, `…359378`, `…503105`, `…659387`: diagnosing the picker defect.
    - `…617065` and `…735536`: PASS on intermediate applies.
    - `…231908`: final.
- **Real Asan requests: zero.** Nothing was imported into the CRM from a live source, and no Mock data was presented as Asan data.

## 5. Revoked pilot password in local files (reported, not deleted)

The P07-revoked pilot password still appears in local files. It is no longer valid, and none of this assignment's files contain it. No file was deleted, because the owner has not authorized cleanup:

- **52 tracked files**, already in Git history: older goal-037/038/040 docs and `scripts/verify-*`, `probe-*` and `crm129-*` harnesses.
- **11 untracked files** in the repository: `packages/twenty-apps/internal/quotation/scripts/probe-enable-outbound.cjs`, `probe-outbound-once.cjs`, `probe-t09-apply-eligible.cjs`, `probe-t09-apply-once.cjs`, and the root `tmp-t08b-cross.cjs`, `tmp-t08b-cross-host.cjs`, `tmp-t08b-gql.cjs`, `tmp-t08b-gql-serial.cjs`, `tmp-t08b-gql-unknown.cjs`, `tmp-t08b-independent.cjs`, `tmp-t08b-overlap.cjs`.
- **In `%TEMP%`:** `g040-124-api.cjs`, `g040-126-diag.cjs`, `g040-126-verify.cjs`, `g040-126b-verify.cjs`, `probe-appvar.cjs`, `probe-decisions.cjs`, `probe-mapping.cjs`, `r04b-probe.cjs`, `t14-probe.cjs`.

Recommended owner action: authorize deleting the untracked and `%TEMP%` files. The tracked occurrences are history of a revoked secret; rewriting Git history is an owner decision. Current protected credential files were not touched.

## 6. Remaining items — owner and external only

| Item | Responsible | Prerequisite |
|---|---|---|
| R02 (T04–T07, incl. T06 residual evidence) | Owner | review and accept |
| R05 (T13–T16 UAT) | Owner | UAT |
| R06 / G0 (T18 evidence) | Owner | acceptance |
| T08, T10, T11, T16, T17 UAT | Owner | UAT as recorded per task |
| T19 G1 real read-only acceptance | Owner, accountant, operator | G-1..G-9: T19 authorization, accountant confirmation, one connection on contract `2026-11-2`, destination, **new read-only credential**, binding, tenant identity |
| Vendor-side rotation of the exposed credential (P07 external part, G-6) | Owner / vendor | — |
| T20 G2 controlled write | Owner | T19 evidence, separate G2 authorization, isolated test company |
| R07 / A20 final provider acceptance | Owner / provider | real T19/T20 evidence |
| A01–A17, A19 live attestations, F04/F06/F07 live parts | External | real destination |
| F05b Enterprise record-level rules | Licence | `BLOCKED_BY_ENTERPRISE_LICENSE`; licensed instance before production use |
| Cleanup of revoked-password probe/tmp files | Owner | authorization (section 5) |

After delivery the work stops and waits for real connection authorization.
