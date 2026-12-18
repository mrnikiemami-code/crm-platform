# T10 — Regression results (§27, G62, G63)

All runs below were executed against the final deployed artifacts (server build 3, quotation app 0.1.120).

## Unit and component suites

| Suite | Log | Exit | Result |
|---|---|---|---|
| Server Jest `src/modules/quotation` (party apply, party outbound, dispatch, authority, adapters, ledger, controllers) | `logs/server-jest-quotation.log` | 0 | 60/60 suites, 643/643 tests |
| App Vitest default (mapping, import plan, identity policy, outbound plan, Mock adapter contracts, UI components) | `logs/app-vitest.log` | 0 | 994 passed, 3 skipped (opt-in scale suite) |
| App Vitest scale suite, executed explicitly (`CRM129_SCALE=1`) | `logs/app-vitest-scale.log` | 0 | 8/8 |

## T10 production-path suites

| Suite | Log | Exit | Result |
|---|---|---|---|
| Integration E01–E10 + gates | `logs/integration-run-0.1.120.log` | 0 | 28/28 PASS |
| Browser W01–W15, both viewports | `logs/browser-run-final.log` | 0 | see T10-BROWSER-ACCEPTANCE |

## T09 dependencies re-run (shared Mock durable storage and connection lock changed in T10)

Outputs of these runs were moved to `regression/` so the committed T09 evidence stays as accepted; the tracked T09 `-latest.json` files were restored.

| Script | Log | Exit | Checks | Evidence |
|---|---|---|---|---|
| `verify-t09-price-transfer-acceptance.cjs` | `logs/regression-verify-t09-price-transfer-acceptance.log` | 0 | P01–P10 PASS (10/10), `T09_PRICE_TRANSFER_ACCEPTANCE_OK` | `regression/t09-price-transfer-1797582342718.json` |
| `verify-t09-final-closure-http.cjs` | `logs/regression-verify-t09-final-closure-http.log` | 0 | 14/14 PASS (S01–S12, connection, preview), `T09_FINAL_CLOSURE_HTTP_OK` | `regression/t09-final-closure-http-1797582379942.json` |
| `verify-t09-gap-closure.cjs` | `logs/regression-verify-t09-gap-closure.log` | 0 | 12/12 PASS (G12, G16–G18, G24, G29–G31, G41, G45, PRESERVATION) | `regression/t09-gap-closure-1797582393661.json` |
| `verify-t09-pg-atomicity.cjs` | `logs/regression-verify-t09-pg-atomicity.log` | 0 | 4/4 PASS (rollback, lock concurrency, versioned price row, cleanup) | `regression/t09-pg-atomicity-results-t10-rerun.json` |
| `verify-t09-gap-closure-browser.cjs` (1440×900, 1280×720) | `logs/regression-verify-t09-gap-closure-browser.log` | 0 | 5/5 per viewport (G04, G37, G50 selected, G39/G50 multibatch, PRESERVATION) | `regression/t09-gap-closure-browser-1797582539836.json`, `regression/t09g-*.png` |
| `verify-t09-localhost-smoke.cjs` | `logs/regression-verify-t09-localhost-smoke.log` | 0 | 4/4 (root, people, price-lists, accounting-settings; origin stays `localhost:3001`) | `regression/t09-localhost-smoke-1797582540094.json/.png` |

Quotation creation/read behaviour is not affected: T10 changed no quotation object, field, permission or logic function used by quotation create/read (diff audit in T10-ARCHITECTURE-MATRIX); quotation preservation classes are byte-identical (T10-HISTORICAL-PRESERVATION).

## Historical customer acceptance 29/29 — disposition

Source: `docs/architecture/goal-040/verification-fast-dev/closure-customers.log` (`SUMMARY total=29 pass=29`), produced by `scripts/uat092-closure-verify-customers.cjs` against an earlier build. Class: **HISTORICAL** — it was not re-executed as-is, because it switches the workspace default accounting connection and confirms «انتقال همه» over owner data, which §3/§25 forbid. Each dependency is re-proved on the current artifacts:

| Historical check | T10 re-execution on current artifacts | Class | Status |
|---|---|---|---|
| setup.default-switched | not repeated (would change owner configuration); the browser suite asserts the default connection is an active Mock and uses it unchanged | BROWSER | PASS (equivalent) |
| preview.fixtures-eligible | W01 decisions `NEEDS_CRM_RECORD` / `LINK_SUGGESTED`; integration A01 | BROWSER, INTEGRATION | PASS |
| preview.duplicate-identity-blocked | W06 rows not selectable, REST apply `NATIONAL_CODE_CONFLICT`; E04 | BROWSER, INTEGRATION | PASS |
| cancel.row-selectable | W05 checkbox selection | BROWSER | PASS |
| cancel.confirmation-shown | W05 «انتقال ۱ مشتری انتخاب‌شده انجام شود؟» | BROWSER | PASS |
| cancel.selection-cleared | W05: selection kept after cancel (D05) and the row is then deselected through its checkbox | BROWSER | PASS |
| cancel.writes-nothing | W05 counts, link, customer and vendor md5 unchanged | BROWSER | PASS |
| selected.row-selectable | W02, W03 | BROWSER | PASS |
| selected.confirmation-shown | W02, W03 confirm dialog | BROWSER | PASS |
| selected.confirm-clicked | W02, W03 | BROWSER | PASS |
| selected.link-created | W02 `…|PERSON`, W03 `…|COMPANY` links read from DB | BROWSER | PASS |
| selected.record-created | W02 Person, W03 Company exist in DB | BROWSER | PASS |
| selected.link-points-to-created-record | W02/W03 link `internalPartyId` = created record id | BROWSER | PASS |
| selected.no-duplicate-record | deterministic customer id per (connection, remote id); E06 same-remote concurrent apply ⇒ one record | BROWSER, INTEGRATION | PASS |
| preserved.row-selectable | W04 | BROWSER | PASS |
| preserved.confirmation-shown | W04 | BROWSER | PASS |
| preserved.links-to-existing-record | W04 link → existing Person | BROWSER | PASS |
| preserved.identity-and-record-kept | W04 `crmRecordUnchanged`; integration G09/G10/G12 | BROWSER, INTEGRATION | PASS |
| bulk.confirmation-shown | W14 confirm; W15 «انتقال همه» dialog | BROWSER | PASS |
| bulk.announces-eligible-count | W15 «انتقال همه: ۴۴ مشتری واجد شرایط. موارد نیازمند بررسی دستی: ۱۳.» | BROWSER | PASS |
| bulk.links-created | W14 «اتصال جدید: ۲», DB links | BROWSER | PASS |
| bulk.no-duplicate-link-per-connection | W13a/W14 DB one link per remote id; E06 competing claims | BROWSER, INTEGRATION | PASS |
| bulk.created-the-cancelled-fixture | not repeated as bulk «انتقال همه» (would import owner customers). Equivalent: the row cancelled in W05 stays eligible (W14 screenshot shows CANCEL «ثبت‌نشده در CRM») and the confirmed path that creates such a row is W02/W14 | BROWSER | PASS (equivalent) |
| bulk.no-orphan-links | cleanup orphan count 0 per viewport; E05 no orphan after rollback | BROWSER, INTEGRATION | PASS |
| persistence.after-reload | W13a, W13b | BROWSER | PASS |
| invariant.item-writes-untouched | preservation compare: catalog items, item links, prices byte-identical | STATIC (SQL digest) | PASS |
| invariant.party-tombstones-preserved | preservation compare tombstone class; E08 tombstone scenario; T09 G30 | STATIC, INTEGRATION | PASS |
| final.no-page-errors | NO-PAGE-ERRORS, 0 page errors per viewport | BROWSER | PASS |
| cleanup.default-restored | default never switched; connection digest equal before/after each T10 suite; flags restored | BROWSER, INTEGRATION | PASS |

29/29 dependencies preserved: 27 re-executed directly, 2 by documented equivalents that avoid owner-data writes.
