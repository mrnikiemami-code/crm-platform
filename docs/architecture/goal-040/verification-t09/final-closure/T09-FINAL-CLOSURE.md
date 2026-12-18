# T09 Final Closure

## Stopping condition

**READY_FOR_OWNER_R03_UAT**

Owner acceptance remains owner-owned. T10 not started.

## Identity

| Field | Value |
|---|---|
| Required architect HEAD | `d5e9fbc2613a16c2e6a79bd99ef3421475147dc1` |
| Installed app | `0.1.117` / `INSTALLED` |
| Runtime origin | `http://localhost:3001` (API `http://localhost:3002`) |
| Single-workspace | `FRONTEND_URL=http://localhost:3001`, `IS_MULTIWORKSPACE_ENABLED=false` |
| Apply-service hash | `d5977dd5a8b5a91d` host = server = worker (unchanged) |
| Draft-target policy hash | `7c600c023d9b350d` host = server = worker (fixed in the price-transfer acceptance task) |
| SDK client generation | PASS via repository `twenty-sdk/dist/cli.cjs` + Windows path preload |

## Architect commits preserved

All commits after `7013274620c` through `d5e9fbc2613` are ancestors of HEAD, including stale publication protection, publication revision contract, preview permissions, shared draft writer validation, multi-batch preview, transfer lock, and 26-item preview regression.

## Mandatory technical results

| Area | Result | Evidence |
|---|---|---|
| Localhost authenticated origin | PASS | `T09-LOCALHOST-SMOKE.json`, smoke screenshots |
| T08 visual 12 findings @ 1440/1280 | PASS | `t08-visual.log`, `visual-results.json`, screenshots |
| Nest HTTP atomic apply + SQL readback | PASS | `t09-final-closure-http-latest.json` S01 |
| Nest mid-batch ORM rollback | PASS | S02 |
| Concurrent import vs import | PASS | S03 |
| Concurrent import vs draft save | PASS | S04 |
| Preview zero writes + digests | PASS | S05 |
| Draft required / published refuse | PASS | S06 |
| Limited-role / unauthorized | PASS | S07 / S08 |
| Multibatch preview 25+1 | PASS | S09 |
| Historical IRR/quotation digests | PASS | S10 |
| Outbound Mock execute | PASS | S11 (app vars enabled; RIAL mock) |
| SDK apply + client-gen + re-plan | PASS | `sdk-apply-0.1.117.log`, `sdk-plan-after-apply-0.1.117.log` |
| Targeted price-transfer gates P01–P10 | PASS | `T09-PRICE-TRANSFER-ACCEPTANCE.md`, `t09-price-transfer-latest.json` |
| Jest quotation | PASS | 60 suites / 627 tests |
| Vitest quotation | PASS | 95 files / 973 tests (1 file and 3 tests skipped) |

The earlier S-gate results above were re-run on the final artifacts (RIAL connection). The G01–G52 matrix was rewritten
per gate and no longer claims 52 PASS; see `T09-G01-G52-FINAL-MATRIX.md`.

## Owner

R03 UAT is for the owner. Do not claim owner acceptance here.
