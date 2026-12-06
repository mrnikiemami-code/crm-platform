# T02 final closure — Supplementary mutation coverage

## GraphQL (runtime harness T02-09)

| Operation | Result |
|---|---|
| `createQuotationRevision` with empty snapshot | `REVISION_IMMUTABLE` |
| `mergeQuotationRevisions` | Refused (platform: no duplicate criteria; merge hooks registered) |
| `mergeQuotations` | Refused (platform: no duplicate criteria; merge hooks registered) |

## Unit / hook inventory (source)

`quotation-revision-write-guard.spec.ts` covers create/update/delete/destroy/restore one+many **and** `quotationRevision.mergeMany` + `quotation.mergeMany` — all refuse with `REVISION_IMMUTABLE` / FORBIDDEN before DB write.

## REST / Import / bulk

- Issuance and lifecycle mutations go only through `POST /rest/quotation/actions` (session). Generic REST record writes to `quotationRevision` are covered by the same workspace pre-query hooks as GraphQL.
- No Import/bulk path is authorized to mint sealed revisions; write-guard module registration is the authority. Live Import/bulk HTTP against revision objects was not separately exercised beyond GraphQL merge/create (platform merge unavailable without duplicate criteria).

## SDK invariant

`snapshotJson` default `{}` and nullable `issuedAt` retained (SDK rejects NOT NULL without non-null default). Runtime seals always set both; `readSealedQuotation` + GraphQL guards fail-closed. Live DB: no empty snapshots / no null `issuedAt` among active revisions.
