# T17 verification — capacity, concurrency, route audit and the draft rounding issue

Branch `feat/crm129-g040-fast-dev`, owner checkpoint `a7baf62d75a` plus the owner's rounding amendment `1100849eb50`. Quotation app 0.1.136 is installed on http://localhost:3001.

The amendment's server validation went out in one server Fast Build: server `dist` built and copied into the server and worker containers, with no Docker image rebuild. `quotation-draft-totals.util.js` has SHA-256 `8e0fb12d…548bdd` on the host, `twenty-server-1` and `twenty-worker-1`.

- **Evidence:** `t17-acceptance-latest.json`, `p04-*.png` and `r05-*.png` in this folder; the logs are in `logs/`.
- **Harness:** `packages/twenty-apps/internal/quotation/scripts/verify-t17-acceptance.cjs` (run stamp `1797857393990`, tag `T17V393990`).
- **Environment:** `ASAN_APPROVED_READ_ENABLED` stays OFF. No call left the machine. The owner's records, default connection, rounding rules, workspace variables and quotation sequence (85) are unchanged by digest and row count.

Result: **18/18 checks PASS**. Status: **T17_TECH_VERIFIED_OWNER_UAT_OPEN**.

## Defects found and fixed in this round

- **Outbound item link past row 100.** The item push read only the first 100 links of the connection to find the item's link. An item whose link sorted later was treated as unlinked, so a push could create it a second time. The push now reads that item's own link by key and refuses a doubled link.
  - Unit test: `accounting-outbound.service.test.ts`.
  - Runtime: the link at position 113 was found and no second vendor item was created.
- **Reverse party links had no paging.** `loadReverseLinks` asked for `first: 200` per chunk without reading `pageInfo`. A longer answer was silently cut short, so a CRM person or company already mapped elsewhere could be offered again.
  - The function now walks every page and refuses a missing `pageInfo`, an unexpected link or a stalled cursor.
  - Unit test: `accounting-party-identity.service.test.ts`.
- **Page-scoped link lookups.** Every paged item or customer page used to load all links of the connection. Pages now ask only for the links of their own rows, in chunks of 100 keys. The read is still complete-or-refused: invalid or repeated ids, links outside the requested keys, a stalled cursor and more than 1,000 pages are all refused. Party import preparation still reads every link, because reverse-conflict detection needs them.
  - Unit tests: `accounting-read-strategy.test.ts` and `accounting-import.service.test.ts`.
- **Draft rounding choice (owner amendment `1100849eb50`, verified here).** The checkpoint's «انتخاب مبنای ۱ ریال» action needed an active stored rule with step 1. The owner workspace has only the 10, 99, 100 and 1000-rial rules, so the action never appeared.
  - The owner's amendment always offers the built-in «بدون رند کردن (تا ریال)» (`NO_COMMERCIAL_ROUNDING`, step 1, no stored record) next to the named rules.
  - The shortcut is now «انتخاب بدون رند کردن».
  - The server refuses the reserved code with a larger step or with a stored rule record.
  - My interim whole-rial fallback was dropped in favour of the amendment.
  - No rounding rule or workspace default changed.

## Runtime results on :3001 (isolated Mock fixture connections, two signed-in sessions plus the limited user)

| Check | Result |
|---|---|
| P04 item pages beyond row 100 | 130 vendor rows in 6 pages, snapshot COMPLETE. The ambiguous SKU is on page 5 (`LINK_AMBIGUOUS`); the exact-identity rows show `LINK_SUGGESTED` |
| P04 item apply in batches | 124 links in 5 batches, exactly one link per row; repeating a batch moves nothing (`ACCOUNTING_ITEM_PLAN_INVALID`) |
| P04 pages after linking, search scope | 24 linked rows beyond row 100 show their link; the search returns its 11 rows |
| P04 customers | 130 rows in 6 pages, 125 links, 25 linked rows beyond row 100 |
| P04 latency and query counts (fixed fixture, after warm-up) | warm page p50/p95 170/209 ms, 3 table scans; refreshed page 238/254 ms, 11 scans; customer refresh 7 scans; item apply batch p50/p95 392/499 ms; customer batch 631/738 ms. Cost per page no longer grows with the connection (one earlier run: warm page 157/175 ms) |
| P04 outbound | a link at position 113 is found and never creates a second vendor item. A concurrent new-customer push from two sessions gives one vendor customer, one link and one `SUCCEEDED:PARTY_CREATE` |
| P04 121-line sealed quotation | QT-1405-000086, 121 lines, total 131,890; sent once (`OK`, then `ALREADY_SUCCEEDED`); the vendor document holds all lines plus the tax and duty rows (123) |
| P04 unpaged snapshot ceiling | 20,001 vendor rows give `INCOMPLETE` / `SNAPSHOT_LIMIT_REACHED`, taking 20,000 of a declared 20,001; never a complete claim. The hard maximum refusal is a unit test, because it is env-only |
| P04 grid on :3001 | all 130 rows are reached through the native pager in pages of at most 25 (25×5 + 5). Select-all checks only the eligible rows of the current page (3 of 5). Searching the ambiguous SKU shows that single row |
| P05 same item / customer received twice | item: `OK`, then `ACCOUNTING_LINK_CONFLICT`; customer: both `OK` with exactly one link |
| P05 link vs catalog save | both `OK`, with a consistent final row |
| P05 failure after the first write | refused with `CATALOG_IDENTITY_CONFLICT`; nothing from the batch persisted; the retry is `OK` |
| P06 draft save vs issue | `QUOTATION_VERSION_CONFLICT` and `OK`; the final version is consistent |
| P06 limited user, other destination | apply items, apply customers, export and push are all `FORBIDDEN`. The other destination gets `QUOTATION_EXPORTED_ELSEWHERE`, and its execute gets `QUOTATION_EXPORT_PREVIEW_STALE` |
| P06 send vs retire | send `OK` and retire `OK`, with exactly one vendor document and one claim; after retirement `CONNECTION_INACTIVE` |
| R05 rounding, both modes | covered in the next section |
| Owner preservation | all 11 table counts are identical; the counter is back at 85; fixtures are removed, including 669 timeline rows and 45 snapshot rows |

### R05 — the owner's rounding example (actual draft in the browser)

The draft holds 7,800,000 at 5% and 620,000 at 10% line discount under `TAX_1000`, with the 1000-rial rule.

1. **Choices offered.** The rounding select offers «بدون رند کردن (تا ریال)» first, followed by every named rule (10, 1000, 100, 99).
2. **Before the action.** The form shows «اختلاف رند در سند ثبت می‌شود؛ انتقال آن به آسان هنوز تأیید نشده است.» and a total of 8,764,000.
3. **After «انتخاب بدون رند کردن».** The warning goes away and the total becomes 8,764,800. Tax 478,080, duty 318,720 and discount 452,000 do not change.
4. **Saved draft.** Code `NO_COMMERCIAL_ROUNDING`, step 1, no rule record, rounding 0.
5. **Unrounded mode.** The draft was issued and sent to Mock exactly once with total 8,764,800.
6. **Rounded mode.** An issued document under the 1000-rial rule keeps all three values in its header: 8,764,800 before rounding, −800 adjustment and 8,764,000 payable. Its transfer stays refused with `DOCUMENT_ROUNDING_NOT_TRANSFERABLE`, because the Asan contract documents no field for the adjustment. The document itself is unchanged.
7. **Reserved choice on the server.** Saving `NO_COMMERCIAL_ROUNDING` with step 1000, or with a stored rule record, is refused with `ROUNDING_MISMATCH`.

The warning and shortcut do not appear on an exact draft, and the shortcut does not appear on a locked document. Rounding rules and the workspace default are unchanged by digest. Screenshots: `r05-draft-rounding-warning.png`, `r05-draft-one-rial-selected.png`.

### Generic write guards (P06)

**Refused, with guarded rows unchanged by digest:**

- **GraphQL on `accountingSyncOperation`:**
  - `updateMany` → `ACCOUNTING_SYNC_OPERATION_WRITE_FORBIDDEN`.
  - `deleteOne` and `restoreMany` → `ACCOUNTING_SYNC_OPERATION_REMOVAL_FORBIDDEN`.
  - `mergeMany` is refused by the engine (no duplicate criteria).
- **GraphQL on `accountingConnection`:**
  - `updateMany` and `deleteOne` → `ACCOUNTING_CONNECTION_WRITE_FORBIDDEN`.
  - `mergeMany` is refused by the engine.
- **GraphQL on `quotationRevision`:** `updateMany`, `deleteOne` and `restoreOne` → `REVISION_IMMUTABLE`.
- **REST:** `PATCH /rest/accountingSyncOperations/:id` and `DELETE /rest/accountingConnections/:id` → 400.

**Open finding (not fixable inside T17): `accountingItemLink` and `accountingPartyLink` have no server write guard.** A workspace role with object-wide write access can edit a link through generic GraphQL; the probe changed a fixture link's `remoteVersion`. The app's own reads refuse malformed or doubled links, but a forged single link would steer a push to another vendor record.

- **Fix:** link write hooks mirroring the sync-ledger hooks (Quotation application only, with no delete, restore or merge).
- **Why not in T17:** such a guard sets a new write policy for link records. Every current writer would need to be confirmed first: the Quotation application, the server apply services and any user unlink path. The handoff asks for guard findings to be reported, not for new policies, so this needs an architect decision before T18.

**API key: NOT_RUN.** Creating an API key for this test would add a workspace credential. The guards key on the Quotation application principal, so an API key gets the same refusal as a user session; this is covered by the server hook unit tests, not by runtime.

## Reused evidence (source unchanged on those paths, not rerun)

- **T09 final closure and price transfer:** catalog and base-price races, draft price-list save and publish versus import, and their lock order.
- **T10:**
  - rollback after the first write;
  - same-remote and competing claims;
  - concurrent outbound G45–G52;
  - customer versus connection retirement;
  - item create push.

  These harnesses flip the workspace variable `ACCOUNTING_OUTBOUND_ENABLED`, which T17 may not change.
- **T11-04:** generic GraphQL guards on quotations.
- **T15:** six-way send race, timeouts before and after commit with no replay, cross-destination guard.
- **T16:**
  - the rebind and history guard;
  - limited role;
  - retired binding;
  - the issued rounded document refused at preview and execute.

## Notes

- **Linked rows labelled `REMOTE_CHANGED`.** After linking with `applyPrices: false`, rows show `REMOTE_CHANGED` because the vendor has a price and the CRM item has none. This is the intended label, not a version mismatch.
- **Cached snapshot after a link.** Right after a link, a page served from the cached snapshot may still show the row as unlinked until it is refreshed. The grid refreshes after its own apply, and the server refuses a second apply of a linked row, so this cannot produce a duplicate link.
- **Temporary SDK key.** The SDK remote's earlier one-day key had expired. A new temporary one-day SDK key (`sdk-0.1.136-t17-temp`) was issued with the server's own command, as in T12; its token was not printed.
- **Route audit.** The P15 per-route evidence matrix is in `T17-ROUTE-MODEL-AUDIT.md`. It covers 47 operations: 18 implemented with evidence references, 9 blocked with no caller, and 20 out of scope.
  - The cap of 100 on recent proformas is a CRM bound.
  - Credential rotation is `BLOCKED_EXTERNAL / NOT_RUN_EXTERNAL`.
  - R02 and R05 remain open.

## Build and tests

- **App tests and typecheck:** app typecheck (`tsgo -p tsconfig.spec.json`) is clean; Vitest gives 1061 passed and 3 skipped. The changed areas are lookup, links, mapping, read strategy, outbound, party identity, rounding rule and the draft form.
- **Server tests and typecheck:** the changed server spec `quotation-draft-totals.util.spec.ts` passes (15), and the server typecheck (`tsgo -p tsconfig.json`) is clean.
- **Build:** a single version bump to 0.1.136, then `apply --no-delete` (`logs/sdk-apply-0.1.136.log`). The follow-up plan reports "No changes" (`logs/sdk-plan-after-apply-0.1.136.log`). Plus the server Fast Build above.

T18 has not been started.
