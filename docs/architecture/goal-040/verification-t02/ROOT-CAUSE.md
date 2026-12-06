# T02 — Root cause

## Symptom (b2d7f71b0f)

Revision metadata allowed incomplete seals at the schema layer:

- `snapshotJson` remained `isNullable: false` with `defaultValue: {}`
- `issuedAt` remained `isNullable: true` (no non-null DATE_TIME default)

## Cause (exact)

1. Attempting to restore pre-`b2d7f71` NOT NULL semantics
   (`snapshotJson` / `issuedAt` with `defaultValue: null`) is rejected by
   the SDK apply pipeline:
   `Default value cannot be null for non-nullable fields`.
2. Therefore schema alone cannot enforce “no empty snapshot / no null
   issuedAt” for RAW_JSON / DATE_TIME under current SDK rules.
3. Historical DB state already has **0** empty snapshots and **0** null
   `issuedAt` among live revisions (27 rows verified). Column defaults
   still allow `{}` / null at the Postgres layer.

## Fail-closed path (no parallel issuer)

| Path | Guard |
|---|---|
| Nest `QuotationRevisionService.sealIfMissing` | Builds full snapshot; refuses `UNIT_MAPPING_REQUIRED` / totals inconsistency; pre-insert `readSealedQuotation` readback (source; ships for next coherent image) |
| GraphQL `quotationRevision.*` hooks | All create/update/delete/restore → `REVISION_IMMUTABLE` |
| Draft save | Session `save-draft` (T01); incomplete unit → `UNIT_MAPPING_REQUIRED`; tampered totals → `TOTALS_INCONSISTENT` |
| Positive fixture | `dev-exercise-crm129-revision-seal.cjs` now resolves an active `quotationUnit` and sets `unitRecordId` / `unitCode` |

## Architect decision required

SDK cannot express NOT NULL without a non-null default for these field
types. Equivalent invariants are enforced in Nest + GraphQL write guards
and proven by T02-01…14. Confirm that fail-closed authority is accepted
in lieu of schema NOT NULL, or authorize a later metadata/SDK change.
