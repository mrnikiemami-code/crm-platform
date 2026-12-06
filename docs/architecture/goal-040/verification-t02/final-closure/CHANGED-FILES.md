# T02 final closure — Changed files

| File | Why |
|---|---|
| Architect commits through `bd5f028…` | Issuer guard, mergeMany hooks, lifecycle history, stricter harness (already committed) |
| `quotation-ui.service.ts` | Refuse same-status transition (`TRANSITION_NOT_ALLOWED`) for T02-10 |
| `quotation-ui.service.spec.ts` | Cover same-status refusal |
| `quotation-revision.service.spec.ts` | Type-safe null unit fixture for tsgo |
| `verify-t02-issuance-runtime.cjs` | Final-closure OUT_DIR; UI tab/click; merge/permission acceptance |
| `verification-t02/final-closure/*` | New evidence (prior verification-t02/ preserved) |

No parallel issuer. No schema NOT NULL change (SDK constraint retained). No migration.
