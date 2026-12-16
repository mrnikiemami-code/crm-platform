# T08 final visual closure — READY_FOR_OWNER_FINAL_T08

- Repository: `mrnikiemami-code/crm-platform`
- Branch: `feat/crm129-g040-fast-dev`
- Required architect HEAD: `a87b62926aeb493f7ea76d22a58cbd7acaf471e4`
- Architect commit preserved: `fix(pricing): compact record workspace and align item identity and selection`
- Quotation app: `0.1.112` applied on `dev-crm129` (plan after apply: No changes)
- Front: Vite `http://localhost:3001`
- Backend image unchanged: `twenty-dev/crm129:1c6346fb7343d8ad154f70406e80f6c91628e97c`
- No Docker rebuild, no backend/DB/port/branch change
- Isolated list used for visual read: `T08A-PARITY-1797392487347` (`bf2aadb6-7ee2-432e-aa33-df3a7bb38c7f`)
- IRR-DEFAULT price count unchanged (`1134`)
- Isolated list price restored to `1000.000000`

## Deploy

Frontend-only Fast Build: `yarn twenty -r dev-crm129 apply`

- Updated in-place front component `price-list-members`
- Checksum `a6a63699ec9f0d36fdbb19bad4f806bb0be9ab131752c87c3e173b1f1bf5d87b` → `ea90b0b566eb24514ba2c6322dfa16947405187a255c14661053a113d57236c4`
- Client-gen after INSTALLED still cannot query `applicationCoreGraphqlSchema`; metadata install completed
- Follow-up `yarn twenty -r dev-crm129 plan`: No changes

Logs: `apply.log`, `plan.log`

## Corrections

- Remaining outer widget border removed only for the solo `priceList` / «کالاها و قیمت‌ها» workspace by using an unframed native layout container. Other front-component widgets keep `StyledWidgetContentFrame`.
- Persistent workspace success text replaced with host `enqueueSnackbar` toasts. Errors stay inline.
- Architect compact CSS kept, except the price-column cap: live `table-layout:fixed` ignored `clamp(140px, 32%, 236px)`, so the column now uses the architect `236px` cap that the required viewports resolve to.
- Approved candidate picker remains `760px` (`min(760px, 100%)`, height `min(680px, 85dvh)`).

## Browser gate

Harness: `packages/twenty-apps/internal/quotation/scripts/verify-t08-final-visual.cjs`  
Evidence: `visual-1797403539963/`

Owner path: `http://localhost:3001/object/priceList/bf2aadb6-7ee2-432e-aa33-df3a7bb38c7f`

| Finding | 1440×900 | 1280×720 |
|---|---|---|
| F01 full record workspace width | PASS (`1187px`) | PASS (`1027px`) |
| F02 no nested card chrome | PASS | PASS |
| F03 no outer widget border | PASS | PASS |
| F04 compact rows | PASS (`51px`) | PASS (`51px`) |
| F05 checkbox aligned to first name line (≤2px) | PASS (`0px`) | PASS (`0px`) |
| F06 SKU aligned with product name | PASS | PASS |
| F07 price inputs, 8px insets, compact `236px` column | PASS | PASS |
| F08 RTL | PASS | PASS |
| F09 Persian numbers | PASS | PASS |
| F10 native success toast, no persistent status | PASS (toast in viewport `296×40` at y=`848`) | — |
| F11 approved 760px picker | PASS (`760×680`) | PASS (`760×612`) |
| F12 no horizontal overflow | PASS | PASS |

Stop for owner final T08 visual acceptance.
