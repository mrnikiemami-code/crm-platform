# T09 Real Concurrency

Production advisory keys exercised via Nest HTTP (not SQL-only simulation).

## S03 Import vs import

Two concurrent `accounting-import-apply-items` for the same free CREATE identity.

- Exactly one success, one failure.
- SQL: one live link, one live catalog item.

## S04 Import vs draft save

Concurrent catalog-only apply and `price-list-version-save` with reviewed `expectedUpdatedAt`.

- No duplicate links.
- Draft remains DRAFT.

Evidence: `t09-final-closure-http-latest.json` S03/S04.
