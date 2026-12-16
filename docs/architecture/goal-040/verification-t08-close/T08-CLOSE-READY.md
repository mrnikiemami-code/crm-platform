# T08 combined close — READY_FOR_OWNER_T08_UAT

- Repository: `mrnikiemami-code/crm-platform`
- Branch: `feat/crm129-g040-fast-dev`
- Required architect HEAD: `79c162a70247c681d522452fce3f81a50d2bfbb8`
- Quotation app: `0.1.109`
- Runtime: existing Vite `http://localhost:3001`, API `http://localhost:3002`
- Image unchanged: `twenty-dev/crm129:1c6346fb7343d8ad154f70406e80f6c91628e97c`
- Fast Dev: host `npx nx build twenty-server --skip-nx-cache` + `docker cp` dist into `twenty-server-1` and `twenty-worker-1`
- IRR-DEFAULT `b2ab658c-7972-4a81-9ae8-3e38cbd93ff2` was not mutated
- No live Asan calls, no T09 work, no new branch/port/database

## Demonstrated correction

Linked Mock `accountingItemLink.observationJson` could be SQL NULL. OBSERVED inventory then failed to persist because parse required prior JSON and TypeORM equality does not match NULL. Persist now seeds source identity for an empty snapshot and updates by link id in that case.

## Automated gates

| Gate | Result |
|---|---|
| `npx tsgo -p tsconfig.json --noEmit` in `twenty-server` | PASS |
| `npx tsgo --noEmit -p tsconfig.spec.json` in quotation | PASS |
| Quotation vitest | 94 files passed, 1 skipped; 970 tests passed, 3 skipped |
| Targeted server Jest (dispatch, version service/policy, write-guard, membership, picker, permission, unit authority/write-guard, price resolution, price-list policy) | 11 suites, 102 tests PASS |

## Live API / GraphQL / SQL

Evidence: `1797396621485/api-results.json` after the final Fast Build.

- Item 1001: stores `90` quantity `0` and `7` quantity `12`; persisted `verifiedInventory` with connection `8343ab54-eb2a-4fe2-bef9-403691f1135b`, `externalItemId` `1001`, `remoteVersion` `mock-cat6-v1`
- Item 1003: PARTIAL; store `90` unavailable/`null`; store `7` quantity `4`; no fake OBSERVED cache
- Service 1020: `NOT_APPLICABLE`
- Limited user Nest inventory: `FORBIDDEN`
- Admin GraphQL returns observation without `serial`/`purchasePrice`; limited GraphQL `PERMISSION_DENIED`
- Item `1001` absent from other workspace schema `workspace_cdf5hcf9jhvle5ny43t2hpkxx`; injected `workspaceId` ignored
- Other-workspace user `party083.mwyesfva@local.test` cannot mint against the default origin (`User is not a member of the workspace`)

## Browser

Evidence: `browser-1797397055302/`

Native catalog tab «اطلاعات حسابداری» on CAT6/1001 showed both Mock warehouses, explicit zero and ۱۲. Item 1003 showed مرکزی نامشخص and دوم ۴. Service 1020 showed «موجودی انبار برای خدمت کاربرد ندارد» with no stock button. After a −16 minute fixture, inventory text was «قدیمی / نامشخص» with last-known ۰ and ۱۲ (`stale-final/stale.json`). Limited user saw denial and no warehouse table.

Isolated list `T08-CLOSE-1797397055302` (`43f8af37-2e07-4c76-b30b-24538ea9b632`):

- Native create, add, save `2500`, publish today
- Native copy/edit `2600`, native publish `2026-12-17`
- Same list id after both publications
- Today picker still returns `2500`
- Overlap publish refused `PRICE_VERSION_OVERLAP`
- Future-only list picker refused `PRICE_LIST_UNAVAILABLE`
- Duplicate item save refused `PRICE_VERSION_ITEM_DUPLICATE`

## AD-G040-001

1. Isolated list id/code unchanged after publication. Mapping still points at IRR-DEFAULT and T07-WHOLESALE. Hash `5c864ad707c085663fa8b1bd77be9532`.
2. Native copy/edit/publish produced exactly one applicable published version today (`2500`) and a scheduled next version. Future-only list refused picker resolution.
3. Duplicate price refused. Overlap refused.
4. Today still resolves `2500` after scheduling `2600` for tomorrow. SENT quotation `f06aab96-f5ed-4948-988b-03b96b7be316` seal unchanged `b3c9cefd4b419b59813e6ef35d9402ca`.
5. IRR-DEFAULT already migrated: versions `1` ended `2026-12-14`, `2` from `2026-12-15`, `3` draft; `1134/1134` prices attached. Version hash unchanged `3c29625b04955d8e2a7702c9d79743e3`. Conflict/disjoint migration covered by unit tests. IRR-DEFAULT was not remigrated.
6. Native UI create/copy/edit/publish plus DB readback on the isolated list. Prior T08-A picker parity remains in `verification-t08a/`.
7. Picker, T06 seal, T07 mapping and permission regressions above. T09 remains unimplemented.

## Database readback

- Isolated versions: `1|PUBLISHED|2026-12-16|2026-12-16`, `2|PUBLISHED|2026-12-17|`, leftover overlap draft `3`
- Isolated prices: `2500` on v1, `2600` on v2
- 1001 observation restored after stale fixture: stores `0` and `12`, capturedAt `2026-12-16T04:57:44.320Z`
- 1003 `observationJson` empty
- No persisted observation contains `serial` or `purchasePrice`

## Remaining notes

Failed publication attempts left extra isolated `T08-CLOSE-*` lists. They were not deleted. T09 is still blocked pending owner T08 UAT.
