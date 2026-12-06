# T02 final closure — Root cause / deltas

## Architect BLOCKED_REPROOF (retained)

Prior executor 14/14 was rejected: browser-fetch issuance, omitted issuer, soft mutation/rollback proofs, missing mergeMany guards, and image not matching source. See `../ARCHITECT-REVIEW.md`.

## Closure deltas

1. **Issuer required** on new seals (`ISSUER_REQUIRED`); snapshot carries issuer fields; historical seals untouched.
2. **UI issuance** via Actions-tab lifecycle buttons (not fetch-only).
3. **mergeMany** pre-query hooks on `quotation` / `quotationRevision`; GraphQL create still `REVISION_IMMUTABLE`. Platform also refuses merge when duplicate criteria are absent — still a blocked bypass.
4. **Same-status transition** (`READY→READY`) previously returned `success:true` (evaluateQuotationMutation skips transition check when status unchanged). Fixed in `QuotationUiService.transition` → `TRANSITION_NOT_ALLOWED`.
5. **SDK metadata** placeholders unchanged; Nest + GraphQL fail-closed invariants proven on the coherent image.
6. **Runtime** rebuilt and redeployed to tip `d919b2d4469…`; lifecycle panel applied via SDK.
