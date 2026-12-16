# Pricing workspace full-width correction — READY_FOR_OWNER_VISUAL_RETEST

- Repository: `mrnikiemami-code/crm-platform`
- Branch: `feat/crm129-g040-fast-dev`
- Required architect HEAD: `e91b83abb280fff4bc5d539415c4344e56ea22ba`
- Architect commit: `fix(pricing): use full record workspace width and remove nested card chrome`
- Quotation app: `0.1.110` applied on `dev-crm129` (plan after apply: No changes)
- Front: Vite `http://localhost:3001`
- Backend image unchanged: `twenty-dev/crm129:1c6346fb7343d8ad154f70406e80f6c91628e97c`
- No Docker rebuild, no backend/DB/port/branch change, no T09
- Isolated list used for visual read: `T08A-PARITY-1797392487347` (`bf2aadb6-7ee2-432e-aa33-df3a7bb38c7f`)
- IRR-DEFAULT price count unchanged (`1134`)

## Deploy

Frontend-only Fast Build: `yarn twenty -r dev-crm129 apply`

- Updated in-place front component `price-list-members`
- Checksum `a03ef92426808530330cc7d7a83798d68bded0aceae035544f6966f594974de6` → `65615b7884394ccb189359e7b51c69816faff6e6412cac04bfe34cf45cea2c52`
- Client-gen after INSTALLED still cannot query `applicationCoreGraphqlSchema`; metadata install completed
- Follow-up `yarn twenty -r dev-crm129 plan`: No changes

Logs: `apply.log`, `plan.log`

## Browser gate

Harness: `packages/twenty-apps/internal/quotation/scripts/verify-pricing-fullwidth-visual.cjs`  
Evidence: `visual-1797398514291/`

Owner path: `http://localhost:3001/object/priceList/bf2aadb6-7ee2-432e-aa33-df3a7bb38c7f`

| Check | 1440×900 | 1280×720 |
|---|---|---|
| Record workspace fills available content width | PASS (`1185px` host/panel) | PASS (`1025px` host/panel) |
| No nested card border / radius / opaque card fill | PASS (border `0`, radius `0`, transparent) | PASS |
| Price input aligned in the unit-price column | PASS (8px / 8px insets, `display:block`, width 100%) | PASS |
| No horizontal overflow | PASS (`scrollWidth` = viewport) | PASS |
| Candidate picker remains 760px | PASS (`760×680`) | PASS (`760×612`, height `min(680px,85dvh)`) |

The previous 940px centered card is gone. The workspace now uses the record content column. Metric inline-end rules and the version-bar card border are removed.

Picker chrome was not changed: `SettingsDialog` xl width remains `min(760px, 100%)`.

Stop for owner visual retest. Do not start T09.
