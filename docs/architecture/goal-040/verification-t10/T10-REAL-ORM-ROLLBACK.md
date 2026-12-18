# T10 — Real Workspace ORM rollback (E05, G27, G28, §16 inbound)

Evidence class: **INTEGRATION**. The operation under test runs through the production path: authenticated HTTP → `AccountingOperationDispatchService` → worker planner → `AccountingPartyApplyService` → `WorkspaceOrmManager.runInWorkspaceTransaction`. Only the fault fixture is seeded with SQL (stated explicitly; it is not counted as Nest integration on its own).

## Method

1. Compute the deterministic link id the service will insert for fixture remote `R.rollback` on fixture connection F: `uuidFrom(sha256('quotation/accounting-party-link:' + JSON.stringify([F, externalPartyId])))`.
2. Seed one blocker row in `_accountingPartyLink` that already holds that id (pointing at a different connection F2 and a different remote id).
3. `POST accounting-import-apply-parties` with `{ externalPartyId: R.rollback, createNew: true }`.
4. Inside one row transaction the service inserts the native Person **first**, then the link; the link insert collides with the blocker.
5. Independent SQL readbacks after the response.
6. Remove only the blocker row, apply the same selection again.

## Result (`integration/t10-party-integration-1797577952301.json`, scenario `E05-G27-G28-inbound-rollback`; re-executed PASS on the final app 0.1.120 in `integration/t10-party-integration-1797581833673.json`)

| Check | Expected | Actual |
|---|---|---|
| Row result | `REFUSED` with failure stage after the customer write | `REFUSED`, code `ACCOUNTING_PARTY_IDENTITY_CONFLICT`, stage `MAPPING_WRITE` |
| Native Person with the stable customer id | absent (rolled back) | `orphanPerson: false` |
| Active mapping for the remote on F | absent | `partialLink: false` |
| Blocker row | unchanged | `F2 | blocker-<stamp>` unchanged |
| Retry after the blocker is removed | succeeds; proves the failure left nothing behind | `CREATED_CUSTOMER` |

## Outbound (no distributed atomicity claimed)

A remote write cannot share the local PostgreSQL transaction. Outbound uses durable claim before dispatch, identity locks, independent readback, then conditional link + ledger completion. A local persistence failure after a real Mock write is proven separately as E08 (T10-RETRY-RECONCILIATION): the operation stays `MANUAL_EXPORT_REQUIRED`, never `SUCCEEDED`, and replay is blocked.

## Unit coverage (supporting only)

`accounting-party-apply.service.spec.ts` (13/13) covers stale plan, explicit link, unchanged reporting and link reconciliation with mocked repositories. It is **not** used as rollback proof.
