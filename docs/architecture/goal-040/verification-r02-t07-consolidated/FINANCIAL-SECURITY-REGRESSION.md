# FINANCIAL-SECURITY-REGRESSION

## Focused tests (exit 0)

- catalog-base-price-write-guard.service.spec.ts
- price-list-write-guard.service.spec.ts
- price-list-policy.spec.ts
- quotation-price-resolution.policy.spec.ts
- accounting-connection-authority.service.spec.ts (26)
- price-tier-mapping.util.spec.ts (3)
- financialTextField.test.ts (3)

## Controls preserved

- Exact decimal TEXT storage; no Number/parseFloat money math in editors
- Active `quotationCurrency` required for priced writes
- Price-list code uniqueness after Persian/Arabic digit normalization
- Mapping save SETTINGS_ROLE + mandatory optimistic binding versions
- Preview does not write catalog/price (unit proof)
- Connection isolation via exclusive lock on mapping save

## T06 residual evidence (12/13/14)

Prior T06 blocked-evidence gates related to financial/security regression are closed for this task by re-running price resolution + write-guard suites and confirming quotation save/issue protections were not weakened in this diff (no T06 policy files removed; ARCH-07 reuses `resolveQuotationCatalogPrice`).
