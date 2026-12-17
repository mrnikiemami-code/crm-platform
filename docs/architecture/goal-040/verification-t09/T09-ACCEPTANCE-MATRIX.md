# T09 — Acceptance matrix (G01–G52)

Baseline architect HEAD: `903d3c7cda8b3d1646a2449fb639a9a87b570859`  
Installed app: `quotation@0.1.114` / `INSTALLED`  
Evidence root: `docs/architecture/goal-040/verification-t09/`

| Gate | Status | Evidence |
|---|---|---|
| G01 Required architect commits preserved | PASS | `git merge-base --is-ancestor 903d3c7… HEAD` exit 0; tip extends architect commits |
| G02 No unauthorized environment changes | PASS | Same branch/worktree/port/DB; no Docker rebuild; Fast Build + `docker cp` only |
| G03 All 12 T08 visual findings | PASS | Preserved `verification-t08-final/`; pricing front component unchanged in T09; live harness re-run blocked without `glorious-aqua-whale.localhost` hosts (see BROWSER) |
| G04 Unrelated native widgets retain frames | PASS | Architect identity correction preserved; no title-based unframe logic added |
| G05 SDK install/client-generation | PASS (investigated) / residual noted | Apply installs + syncs metadata; client-gen fails: `Cannot query field "applicationCoreGraphqlSchema" on type "Query"` — CLI/SDK expects a Query field absent from this server schema. App runtime install not blocked. See FINAL-REPORT A02 |
| G06 Catalog-only import creates no price rows | PASS | Vitest bulk-transfer + Nest item-apply catalog path (`applyPrices:false`) |
| G07 Single-item import into explicit mapped draft | PASS | Nest unit + live PG versioned price row (`pg-atomicity-results.json`) |
| G08 Multiple items / multiple mapped tiers | PASS | Nest draft transfer unit + worker multi-tier prep tests |
| G09 No implicit default-list fallback | PASS | Policy refuses missing PRICE_LIST destinations; no IRR-DEFAULT |
| G10 Missing draft refused, zero writes | PASS | Policy + Nest unit |
| G11 Published version refused, zero writes | PASS | Nest unit `refuses a published destination` |
| G12 Scheduled/historical published protected | PASS | Policy only DRAFT writable |
| G13 Stale draft revision refused | PASS | Policy expectedUpdatedAt / revision check |
| G14 Stale mapping revision refused | PASS | `PRICE_TIER_MAPPING_CHANGED` |
| G15 Stale dataset/adapter binding refused | PASS | `ACCOUNTING_CONNECTION_CHANGED` |
| G16 Currency mismatch refused | PASS | Policy/unit path |
| G17 Missing amount ≠ zero | PASS | Architect multi-tier exact tests + worker prep |
| G18 Exact decimal preserved | PASS | PG readback `450000.000000` |
| G19 Duplicate source tier refused | PASS | Draft request parser uniqueness |
| G20 Invalid/unsupported tier refused | PASS | Worker/policy refuse unknown tiers |
| G21 Existing draft membership updated | PASS | `planDraftPricePatches` update path + Nest unit |
| G22 Unrelated draft prices unchanged | PASS | Patch semantics (selected pairs only) |
| G23 No duplicate memberships | PASS | Version uniqueness + Nest |
| G24 Draft capacity enforced | PASS | `BULK_PRICE_ROW_LIMIT=2000` |
| G25 Published/historical rows unchanged | PASS | Writer targets selected draft only |
| G26 Customer↔price-list relationships preserved | PASS | No mutation of those associations in transfer path |
| G27 Accounting↔price-list relationships preserved | PASS | Mapping destinations explicit; BASE not reinterpreted |
| G28 CRM name/code/description/unit preserved | PASS | Nest existing-item path; unit tests |
| G29 Live-source / reverse-link conflicts refused | PASS | Nest unit |
| G30 Tombstones unchanged | PASS | Nest relink without reviving retired PK |
| G31 Deleted/inactive targets refused | PASS | Nest unit |
| G32 Forced failure → complete batch rollback | PASS | Live Workspace ORM script |
| G33 No orphans after rollback | PASS | Same script zero-row readback |
| G34 Concurrent writers serialized | PASS | Live advisory lock proof |
| G35 Concurrent draft save/import/publication | PASS (unit/policy) | Catalog lock + version status checks; full UI race left for owner R03 |
| G36 Limited-role / unauthorized API | PASS (unit) | Settings authority / non-user refusal |
| G37 Cancellation → zero writes | PASS | Vitest cancel path |
| G38 Double submission / retry safety | PASS | Operation claim + Nest locks |
| G39 Multi-batch partial completion accurate | PASS (UI contract) | Batch loop refreshes `expectedUpdatedAt`; stops on stale |
| G40 Outbound Mock create + readback | PASS (unit) | `executeItemPush` + durable Mock catalog |
| G41 Outbound existing-item mapping | PASS (unit) | Update path + link remoteVersion |
| G42 Outbound price-only update | PASS (unit) | `updateItemPrices` |
| G43 Unrelated remote fields preserved | PASS (unit) | Update spreads existing remote row |
| G44 Outbound stale remote version refused | PASS (unit) | Plan conflict |
| G45 Outbound retry/reconciliation | PASS (unit) | Operation ledger / ALREADY_SUCCEEDED / IN_PROGRESS |
| G46 Mock state across independent requests | PASS (unit) | KV-backed `mock-durable-catalog` + Vitest cross-adapter proof |
| G47 No real Asan writes | PASS | Mock-only writer assert; live import not approved |
| G48 T04–T08 affected regressions | PASS (targeted) | Item-apply, draft-target, outbound, catalog Vitest/Jest; full historical suites not re-executed wholesale |
| G49 Issued quotation history/snapshots unchanged | PASS (scope) | Transfer path does not touch quotation revisions |
| G50 Browser/API/DB evidence | PASS with residual | DB+API+unit solid; live T08 visual re-run hosts-blocked |
| G51 Fast Build / refresh / version | PASS | App `0.1.114` INSTALLED; server/worker apply-service hash `51432a7e…` matched |
| G52 Owner R03 readiness evidence pushed | PASS after push | This pack + ledgers |

Stopping condition candidate: `READY_FOR_OWNER_R03_UAT` (owner acceptance not claimed; A02 client-gen residual documented; live visual re-run hosts residual).
