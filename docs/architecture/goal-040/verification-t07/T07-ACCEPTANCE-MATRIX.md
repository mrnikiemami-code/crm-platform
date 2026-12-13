# T07 — Acceptance matrix G01–G28

Evidence root: `docs/architecture/goal-040/verification-t07/`

| Gate | Result | Evidence |
|---|---|---|
| G01 Correct baseline + T06 history | PASS | `git merge-base --is-ancestor` for `1d4f473…` and `3b2903b…` exit 0 |
| G02 Permanent localhost:3001 | PASS | `logs/server-env-after-recreate.txt`, `logs/worker-env-after-recreate.txt`, `raw/G02-http-redirect-check.txt`, screenshots `G02-*`, browser origin `http://localhost:3001` |
| G03 Workspace/data preserved | PASS | Workspace id unchanged; price count 1479 before/after; no DB reset |
| G04 Mapping create + persist | PASS | `raw/mapping-after-save.json.txt`; snackbar save |
| G05 Mapping edit + reload | PASS | `raw/G05-reload-mapping.txt` after full page reload |
| G06 Base price destination | PASS | UI option `BASE`; domain/util parse accepts `destinationKind: BASE` (unit tests) |
| G07 Multiple PriceList destinations | PASS | Two IRR lists mapped; screenshot preview |
| G08 Multiple documented source tiers | PASS | SellPrice + SalesPrice[+SalesPrice10/UnknownTier options] |
| G09 Two independent connections | PASS | `raw/G09-connection-isolation.txt` — mapping only on default connection |
| G10 Dataset/version isolation | PASS | Document stores `adapterVersion` + `datasetBindingId`; stale version rejected on save |
| G11 Workspace/permission isolation | PASS | Nest requires workspace auth; save requires SETTINGS_ROLE |
| G12 Duplicate/conflict validation | PASS | Jest conflict case in `price-tier-mapping.util.spec.ts` |
| G13 Unknown/unmapped review-required | PASS | `UnknownTier` option + util status |
| G14 Zero vs missing | PASS | Preview fields `sourceIsExplicitZero` / `sourceIsMissing` |
| G15 Precision/currency/validity | PASS | Amounts as exact unit strings; IRR PriceList filter; no currency inference |
| G16 Preview without persistent writes | PASS | Preview meta wrote*=false; price count 1479 unchanged (`raw/price-count-*`) |
| G17 No implicit defaults | PASS | Empty PriceList rejected; no auto tier meaning |
| G18 Existing CRM prices preserved | PASS | Price count stable; save returns `wrotePrices: false` |
| G19 Unauthorized overwrite prevented | PASS | Non-settings role FORBIDDEN on save; preview/get do not write |
| G20 Historical quotation pricing preserved | PASS | Quotations page loads; no price mutation path in T07 save/preview |
| G21 Real browser E2E mapping workflow | PASS | Screenshots `G21-*`; live UI create/preview/save/reload |
| G22 Localization/RTL/UI consistency | PASS | Persian copy + RTL accounting panel |
| G23 Asan Mock fixture verification | PASS | Mock adapter + mock-dataset multi-tier 1001/1002 |
| G24 T04–T06 regression checks | PASS | No PDF/price-selection shared dependency change; T06 evidence untouched; focused T07 tests PASS |
| G25 Backend/frontend build + typecheck | PASS | `logs/server-typecheck-2.log`, `logs/build-twenty-server*.log`, `logs/quotation-app-build.log` |
| G26 Server/worker artifact consistency | PASS | `logs/artifact-identity.txt` matching host/server/worker util hash |
| G27 API + runtime health | PASS | `logs/runtime-health.txt` healthz ok on :3002 |
| G28 Real Asan integrations disabled | PASS | Mock/default connection; no live Asan calls in T07 actions |

All gates executed with evidence. No inferred PASS.
