# SDK plan / apply decision

## Plan command

```text
yarn twenty -r dev-crm129 plan
```

Logged in `sdk-plan.txt`.

## Result

**FAIL / incompatible plan — apply NOT executed.**

Original plan error:

```text
Sync failed with 1 error
viewField: 1 error
  1. INVALID_VIEW_DATA: Label identifier view field has to be in the lowest position
     (universalIdentifier: 2c57e7b5-f149-5de6-823d-ed9a1e4fac55)
```

That identifier is `PRICE_LISTS_VIEW_FIELDS.name` in
`packages/twenty-apps/internal/quotation/src/constants/universal-identifiers.ts`.
In `src/views/price-lists.view.ts`, `code` is `position: 0` and `name` is
`position: 1`, so the label-identifier field is not at the lowest position.

## Apply

- `--no-delete` apply: **NOT_RUN** (stopped by verification gate after plan failure;
  also stopped by front typecheck FAIL per INTEGRATED-VERIFICATION.md).
- No metadata create/change/destroy performed in this verification turn.
- No schema reset, backfill, or delete.

## Preflight stop rule

INTEGRATED-VERIFICATION.md: stop before metadata apply if compile/DI/test failure
or incompatible SDK plan. Both conditions present:

1. `twenty-front` typecheck FAIL (`EventRow.tsx:171`)
2. SDK plan INVALID_VIEW_DATA
