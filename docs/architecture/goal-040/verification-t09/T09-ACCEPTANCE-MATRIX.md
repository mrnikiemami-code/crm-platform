# T09 — Acceptance matrix (G01–G52) — CORRECTED AFTER ARCHITECT REJECTION

Previous unconditional PASS claims are **withdrawn**.  
Authoritative repair matrix: `T09-REPAIR-ACCEPTANCE-MATRIX.md`  
Stopping condition: **T09_BLOCKED_WITH_EVIDENCE**

Baseline HEAD: `4a529fb083a82dca787f460d4758796057996688`  
Installed app: `quotation@0.1.115` / `INSTALLED`

| Gate | Status | Evidence class |
|---|---|---|
| G01 architect commits preserved | PASS | git ancestry |
| G02 no unauthorized env changes | PASS | same branch/port/DB; compose recreate server/worker; no image rebuild |
| G03 T08 12 visual findings | BLOCKED_EVIDENCE | localhost harness timeout (`t08-visual-localhost-repair.log`) |
| G04 unrelated widget frames | BLOCKED_EVIDENCE | not re-proven this repair |
| G05 SDK client-generation | BLOCKED_EVIDENCE | install OK; client-gen fails missing `applicationCoreGraphqlSchema` |
| G06 catalog-only no prices | UNIT | Nest/Vitest |
| G07 single-item explicit draft | UNIT + SIMULATED | Nest unit + SQL fixture row |
| G08 multi-item multi-tier | UNIT | Nest/worker tests |
| G09 no implicit default list | UNIT | policy |
| G10 missing draft refused | UNIT | policy/Nest |
| G11 published refused | UNIT | Nest |
| G12 scheduled/historical protected | UNIT | policy |
| G13 stale draft revision | UNIT | policy |
| G14 stale mapping revision | UNIT | policy |
| G15 stale dataset/adapter | UNIT | policy |
| G16 currency mismatch | UNIT | policy |
| G17 missing ≠ zero | UNIT | architect tests |
| G18 exact decimal | SIMULATED | SQL readback |
| G19 duplicate source tier | UNIT | parser |
| G20 invalid tier | UNIT | policy |
| G21 existing membership update | UNIT | patches |
| G22 unrelated draft prices | UNIT | patch semantics |
| G23 no duplicate memberships | UNIT | Nest |
| G24 capacity limit | UNIT | constant/enforcement |
| G25 published rows unchanged | UNIT | DRAFT-only writer |
| G26 customer↔list relationships | BLOCKED_EVIDENCE | no before/after readback executed |
| G27 accounting↔list relationships | BLOCKED_EVIDENCE | no before/after readback executed |
| G28 CRM fields preserved | UNIT | Nest |
| G29 live/reverse conflicts | UNIT | Nest |
| G30 tombstones | UNIT | Nest |
| G31 deleted/inactive refused | UNIT | Nest |
| G32 forced failure rollback | SIMULATED | SQL advisory-lock script — **not** Nest apply path |
| G33 no orphans after rollback | SIMULATED | same SQL script |
| G34 concurrent writers | SIMULATED | SQL lock race — **not** Nest concurrent apply |
| G35 concurrent draft save/import/publish | BLOCKED_EVIDENCE | not executed as Nest/HTTP race |
| G36 limited-role API | UNIT | Nest authority |
| G37 cancellation zero writes | UNIT | Vitest |
| G38 double submission/retry | UNIT | claims/locks |
| G39 multi-batch partial reporting | UNIT/source | UI uses server receipts; browser not re-run |
| G40–G46 outbound Mock suite | UNIT | Vitest/service tests; browser/HTTP not re-run |
| G47 no real Asan | PASS | mock-only assert |
| G48 T04–T08 regressions | PARTIAL | targeted Jest/Vitest only |
| G49 quotation history unchanged | BLOCKED_EVIDENCE | no before/after snapshot suite |
| G50 browser/API/DB evidence | BLOCKED_EVIDENCE | incomplete vs mandatory matrix |
| G51 Fast Build / version | PASS | `0.1.115` installed; hash `dc89d4b76c1a4c73` matched |
| G52 owner R03 readiness | BLOCKED_EVIDENCE | mandatory gates still open |

Do not treat UNIT or SIMULATED rows as executed Nest/browser integration PASS.
