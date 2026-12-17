# T09 Outbound Mock HTTP

## Preconditions

- Application variables `ACCOUNTING_OUTBOUND_ENABLED` and `ACCOUNTING_DOCUMENT_EXPORT_ENABLED` set `true` for quotation app via metadata mutation (workspace application variables; not container-only env).
- Mock connection with confirmed `moneyUnit=RIAL` (fallback `8343ab54-…`).

## S11 Result

- Preview: success, outbound flags true.
- Execute: `outcome=SUCCEEDED` with remote `externalItemId`.
- Live Asan remains refused by adapter `isLive` checks; only Mock writes exercised.

Evidence: `t09-final-closure-http-latest.json` → `S11-outbound-item-push`.
